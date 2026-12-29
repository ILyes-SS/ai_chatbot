"use server";

import { ObjectId, type Db, type WithId, type Document } from "mongodb";
import type { UIMessage } from "ai";
import { nanoid } from "nanoid";
import { getDb, getAuthSession, getOrCreateUserId } from "@/lib/db-helpers";
import {
  createConversationSchema,
  updateConversationSchema,
  type CreateConversationData,
  type UpdateConversationData,
} from "@/lib/schemas/conversation";
import { toPublicMessages } from "@/lib/share";
import type { Conversation } from "@/types";

const COLLECTION = "conversation";

/** A public copy of a chat. `_id` is the secret in the link. */
type Share = {
  _id: string;
  conversationId: ObjectId;
  userId: string;
  title: string;
  messages: UIMessage[];
  updatedAt: Date;
};
const shares = (db: Db) => db.collection<Share>("share");

/**
 * Converts a MongoDB document to a plain object with all ObjectId fields
 * serialised to strings so the result is safe to return from server actions.
 */
function serialize(doc: WithId<Document>): Conversation {
  return {
    _id: doc._id.toString(),
    title: doc.title ?? "Untitled",
    pinned: doc.pinned ?? false,
    projectId: doc.projectId instanceof ObjectId
      ? doc.projectId.toString()
      : doc.projectId ?? null,
    userId: doc.userId,
    messages: doc.messages ?? [],
    updatedAt: doc.updatedAt?.toISOString() || null,
    createdAt: doc.createdAt?.toISOString() || null,
  };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------
export async function createConversation(data: CreateConversationData) {
  try {
    const parsed = createConversationSchema.safeParse(data);

    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message };
    }

    const userId = await getOrCreateUserId();

    const db = await getDb();
    const now = new Date();

    const doc = {
      _id: new ObjectId(parsed.data.id),
      userId,
      title: parsed.data.title,
      projectId: parsed.data.projectId
        ? new ObjectId(parsed.data.projectId)
        : null,
      messages: [],
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };

    const result = await db.collection(COLLECTION).insertOne(doc);

    return {
      success: true as const,
      data: {
        ...doc,
        _id: result.insertedId.toString(),
        projectId: doc.projectId?.toString() ?? null,
      },
    };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to create conversation",
    };
  }
}

// ---------------------------------------------------------------------------
// Read — single by id
// ---------------------------------------------------------------------------
export async function getConversationById(id: string) {
  try {
    const session = await getAuthSession();
    const db = await getDb();

    const conversation = await db
      .collection(COLLECTION)
      .findOne({ _id: new ObjectId(id), userId: session.user.id });

    if (!conversation) {
      return { success: false as const, error: "Conversation not found" };
    }

    return { success: true as const, data: serialize(conversation) };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to fetch conversation",
    };
  }
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------
export async function updateConversation(
  id: string,
  data: UpdateConversationData,
  options?: { overwriteMessages?: boolean }
) {
  try {
    const session = await getAuthSession();
    const parsed = updateConversationSchema.safeParse(data);

    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message };
    }

    const db = await getDb();

    // Build the $set and optional $push operations
    const setFields: Record<string, unknown> = { updatedAt: new Date() };

    if (parsed.data.title !== undefined) setFields.title = parsed.data.title;
    if (parsed.data.pinned !== undefined) setFields.pinned = parsed.data.pinned;
    if (parsed.data.projectId !== undefined) {
      setFields.projectId = parsed.data.projectId 
        ? new ObjectId(parsed.data.projectId) 
        : null;
    }

    const updateDoc: any = {
      $set: setFields,
    };

    if (parsed.data.messages) {
      if (options?.overwriteMessages) {
        setFields.messages = parsed.data.messages;
      } else if (parsed.data.messages.length > 0) {
        updateDoc.$push = {
          messages: { $each: parsed.data.messages },
        };
      }
    }

    const result = await db
      .collection(COLLECTION)
      .updateOne(
        { _id: new ObjectId(id), userId: session.user.id },
        updateDoc,
      );

    if (result.matchedCount === 0) {
      return { success: false as const, error: "Conversation not found" };
    }

    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to update conversation",
    };
  }
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------
export async function deleteConversation(id: string) {
  try {
    const session = await getAuthSession();
    const db = await getDb();

    const result = await db
      .collection(COLLECTION)
      .deleteOne({ _id: new ObjectId(id), userId: session.user.id });

    if (result.deletedCount === 0) {
      return { success: false as const, error: "Conversation not found" };
    }

    await shares(db).deleteOne({ conversationId: new ObjectId(id) });

    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to delete conversation",
    };
  }
}

// ---------------------------------------------------------------------------
// Share — a read-only copy that anyone with the link can open
// ---------------------------------------------------------------------------
/** Returns the id of the chat's public link, or null if it is not shared. */
export async function getShareId(id: string) {
  const session = await getAuthSession();
  const share = await shares(await getDb()).findOne(
    { conversationId: new ObjectId(id), userId: session.user.id },
    { projection: { _id: 1 } },
  );
  return share?._id ?? null;
}

/** Copies the chat as it is now, so later messages stay private. Sharing again updates the same link. */
export async function shareConversation(id: string) {
  try {
    const conversation = await getConversationById(id);
    if (!conversation.success) return conversation;
    const { title, messages = [], userId } = conversation.data;
    if (messages.length === 0) {
      return { success: false as const, error: "Send a message before sharing this chat" };
    }

    const share = await shares(await getDb()).findOneAndUpdate(
      { conversationId: new ObjectId(id), userId },
      {
        $set: { title, messages: toPublicMessages(messages), updatedAt: new Date() },
        $setOnInsert: { _id: nanoid() },
      },
      { upsert: true, returnDocument: "after", projection: { _id: 1 } },
    );
    return { success: true as const, shareId: share!._id };
  } catch (error) {
    console.error("Failed to share conversation", error);
    return { success: false as const, error: "Failed to share conversation" };
  }
}

export async function unshareConversation(id: string) {
  try {
    const session = await getAuthSession();
    await shares(await getDb()).deleteOne({ conversationId: new ObjectId(id), userId: session.user.id });
    return { success: true as const };
  } catch (error) {
    console.error("Failed to stop sharing conversation", error);
    return { success: false as const, error: "Failed to stop sharing" };
  }
}
