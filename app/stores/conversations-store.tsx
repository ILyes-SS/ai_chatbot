"use client";

import React, { createContext, useContext, useState, useCallback, useRef } from "react";
import {
  createConversation as serverCreateConversation,
  updateConversation as serverUpdateConversation,
  deleteConversation as serverDeleteConversation,
} from "@/actions/conversations";
import type { CreateConversationData, UpdateConversationData } from "@/lib/schemas/conversation";
import { useToast } from "./toast";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface ConversationItem {
  _id: string;
  title: string;
  pinned: boolean;
  projectId?: string | null;
  updatedAt: string | null;
  createdAt?: string | null;
}

interface ConversationsContextValue {
  conversations: ConversationItem[];
  /** Adds the chat at once and returns its id. The server is told in the background. */
  optimisticAddConversation: (data: Omit<CreateConversationData, "id">) => string;
  /** For a chat created in this tab: settles once the server has stored it. */
  whenCreated: (id: string) => Promise<void> | undefined;
  optimisticUpdateConversation: (id: string, data: UpdateConversationData, options?: { overwriteMessages?: boolean }) => void;
  optimisticDeleteConversation: (id: string) => void;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Same shape as a MongoDB ObjectId: 4 bytes of time, 8 random bytes. */
function newObjectId() {
  const random = crypto.getRandomValues(new Uint8Array(8));
  return (
    Math.floor(Date.now() / 1000).toString(16).padStart(8, "0") +
    Array.from(random, (b) => b.toString(16).padStart(2, "0")).join("")
  );
}

// ---------------------------------------------------------------------------
// Sorting helper
// ---------------------------------------------------------------------------
function sortConversations(list: ConversationItem[]): ConversationItem[] {
  return [...list].sort((a, b) => {
    // Pinned first
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    // Then by updatedAt descending
    const aTime = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const bTime = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    return bTime - aTime;
  });
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
const ConversationsContext = createContext<ConversationsContextValue | null>(null);

export function useConversations() {
  const ctx = useContext(ConversationsContext);
  if (!ctx) throw new Error("useConversations must be used within <ConversationsProvider>");
  return ctx;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------
interface ConversationsProviderProps {
  initialConversations: ConversationItem[];
  children: React.ReactNode;
}

export function ConversationsProvider({ initialConversations, children }: ConversationsProviderProps) {
  const [conversations, setConversations] = useState<ConversationItem[]>(() =>
    sortConversations(initialConversations),
  );
  const { showToast } = useToast();

  const deletedIds = useRef<Set<string>>(new Set());
  const pendingUpdates = useRef<Map<string, Partial<ConversationItem>>>(new Map());

  // Merge in server data when it arrives. Chats the server list does not have yet
  // (just created in this tab) are kept.
  React.useEffect(() => {
    setConversations((prev) => {
      const fresh = initialConversations
        .filter((c) => !deletedIds.current.has(c._id))
        // Pending edits win, so they don't flip back to stale server state
        .map((c) => ({ ...c, ...pendingUpdates.current.get(c._id) }));
      const freshIds = new Set(fresh.map((c) => c._id));
      return sortConversations([...prev.filter((c) => !freshIds.has(c._id)), ...fresh]);
    });
  }, [initialConversations]);

  // Use a ref to always have access to the latest state in async callbacks
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  // ── Create ──────────────────────────────────────────────────────────────
  const creations = useRef<Map<string, Promise<void>>>(new Map());

  const optimisticAddConversation = useCallback(
    (data: Omit<CreateConversationData, "id">): string => {
      const id = newObjectId();
      const now = new Date().toISOString();
      setConversations((prev) =>
        sortConversations([
          { _id: id, title: data.title, pinned: false, projectId: data.projectId ?? null, updatedAt: now, createdAt: now },
          ...prev,
        ]),
      );

      creations.current.set(
        id,
        serverCreateConversation({ ...data, id })
          .catch(() => ({ success: false as const, error: "Failed to create conversation" }))
          .then((result) => {
            if (result.success) return;
            setConversations((prev) => prev.filter((c) => c._id !== id));
            showToast(result.error || "Failed to create conversation", "error");
          }),
      );
      return id;
    },
    [showToast],
  );

  const whenCreated = useCallback((id: string) => creations.current.get(id), []);

  // ── Update ──────────────────────────────────────────────────────────────
  const optimisticUpdateConversation = useCallback(
    (id: string, data: UpdateConversationData, options?: { overwriteMessages?: boolean }) => {
      const snapshot = conversationsRef.current;

      // Track pending update to protect against stale server pushes during navigation
      pendingUpdates.current.set(id, { ...pendingUpdates.current.get(id), ...data });

      // Optimistic: apply updates immediately
      setConversations((prev) =>
        sortConversations(
          prev.map((c) => {
            if (c._id !== id) return c;
            const updated = { ...c, updatedAt: new Date().toISOString() };
            if (data.title !== undefined) updated.title = data.title;
            if (data.pinned !== undefined) updated.pinned = data.pinned;
            if (data.projectId !== undefined) updated.projectId = data.projectId;
            return updated;
          }),
        ),
      );

      // Fire server action
      serverUpdateConversation(id, data, options).then((result) => {
        pendingUpdates.current.delete(id);
        if (!result.success) {
          // Rollback
          setConversations(sortConversations(snapshot));
          showToast(result.error || "Failed to update conversation", "error");
        }
      }).catch(() => {
        pendingUpdates.current.delete(id);
        setConversations(sortConversations(snapshot));
        showToast("Failed to update conversation", "error");
      });
    },
    [showToast],
  );

  // ── Delete ──────────────────────────────────────────────────────────────
  const optimisticDeleteConversation = useCallback(
    (id: string) => {
      const snapshot = conversationsRef.current;

      // Track deletion to protect against stale server pushes during navigation
      deletedIds.current.add(id);

      // Optimistic: remove immediately
      setConversations((prev) => prev.filter((c) => c._id !== id));

      serverDeleteConversation(id).then((result) => {
        if (!result.success) {
          deletedIds.current.delete(id);
          setConversations(sortConversations(snapshot));
          showToast(result.error || "Failed to delete conversation", "error");
        }
      }).catch(() => {
        deletedIds.current.delete(id);
        setConversations(sortConversations(snapshot));
        showToast("Failed to delete conversation", "error");
      });
    },
    [showToast],
  );

  return (
    <ConversationsContext.Provider
      value={{
        conversations,
        optimisticAddConversation,
        whenCreated,
        optimisticUpdateConversation,
        optimisticDeleteConversation,
      }}
    >
      {children}
    </ConversationsContext.Provider>
  );
}
