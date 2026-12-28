"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Conversation } from "@/types";
import type { ConversationItem } from "./conversations-store";
import type { ProjectItem } from "./projects-store";

export interface Boot {
  /** null for guests */
  user: { name: string; email: string; image?: string | null } | null;
  conversations: ConversationItem[];
  projects: ProjectItem[];
}

declare global {
  interface Window {
    __boot?: Promise<Boot>;
    __chat?: { id: string; data: Promise<Conversation | null> };
  }
}

const fetchBoot = async (): Promise<Boot> => {
  const res = await fetch("/api/bootstrap");
  if (!res.ok) throw new Error("Failed to load your chats");
  return res.json();
};

const pendingChats = new Map<string, Promise<Conversation | null>>();

/** Starts loading a chat, for example when the pointer reaches its link. */
export function preloadChat(id: string) {
  let pending = pendingChats.get(id);
  if (!pending) {
    pending = window.__chat?.id === id
      ? window.__chat.data
      : fetch(`/api/chats/${id}`).then((r) => (r.ok ? r.json() : null));
    window.__chat = undefined;
    pendingChats.set(id, pending);
    pending.catch(() => pendingChats.delete(id));
  }
  return pending;
}

/** Returns a chat, using the preloaded copy once. */
export function takeChat(id: string) {
  const pending = preloadChat(id);
  pendingChats.delete(id);
  return pending;
}

const BootContext = createContext<{ boot: Boot | null; refresh: () => void }>({ boot: null, refresh: () => {} });
export const useBoot = () => useContext(BootContext);

export function BootProvider({ children }: { children: (boot: Boot | null) => React.ReactNode }) {
  const [boot, setBoot] = useState<Boot | null>(null);

  const refresh = useCallback(() => {
    fetchBoot().then(setBoot).catch((e) => console.error(e));
  }, []);

  useEffect(() => {
    const first = window.__boot ?? fetchBoot();
    window.__boot = undefined;
    first.catch(fetchBoot).then(setBoot).catch((e) => console.error(e));
  }, []);

  return <BootContext.Provider value={{ boot, refresh }}>{children(boot)}</BootContext.Provider>;
}
