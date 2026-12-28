"use server";

import { ObjectId } from "mongodb";
import { getDb, getAuthSession, getOrCreateUserId } from "@/lib/db-helpers";
import {
  createProjectSchema,
  updateProjectSchema,
  type CreateProjectData,
  type UpdateProjectData,
} from "@/lib/schemas/project";

const COLLECTION = "project";

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------
export async function createProject(data: CreateProjectData) {
  try {
    const parsed = createProjectSchema.safeParse(data);

    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message };
    }

    const userId = await getOrCreateUserId();

    const db = await getDb();
    const now = new Date();

    const doc = {
      userId,
      title: parsed.data.title,
      context: parsed.data.context ?? "",
      media: parsed.data.media ?? [],
      createdAt: now,
      updatedAt: now,
    };

    const result = await db.collection(COLLECTION).insertOne(doc);

    return {
      success: true as const,
      data: { ...doc, _id: result.insertedId.toString() },
    };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to create project",
    };
  }
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------
export async function updateProject(
  id: string,
  data: UpdateProjectData,
) {
  try {
    const session = await getAuthSession();
    const parsed = updateProjectSchema.safeParse(data);

    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message };
    }

    const db = await getDb();

    const setFields: Record<string, unknown> = { updatedAt: new Date() };

    if (parsed.data.title !== undefined) setFields.title = parsed.data.title;
    if (parsed.data.context !== undefined) setFields.context = parsed.data.context;
    if (parsed.data.media !== undefined) setFields.media = parsed.data.media;

    const result = await db
      .collection(COLLECTION)
      .updateOne(
        { _id: new ObjectId(id), userId: session.user.id },
        { $set: setFields },
      );

    if (result.matchedCount === 0) {
      return { success: false as const, error: "Project not found" };
    }

    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to update project",
    };
  }
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------
export async function deleteProject(id: string) {
  try {
    const session = await getAuthSession();
    const db = await getDb();

    const result = await db
      .collection(COLLECTION)
      .deleteOne({ _id: new ObjectId(id), userId: session.user.id });

    if (result.deletedCount === 0) {
      return { success: false as const, error: "Project not found" };
    }

    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to delete project",
    };
  }
}
