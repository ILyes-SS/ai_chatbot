"use client";

import React from "react";
import { BootProvider } from "./boot";
import { ToastProvider } from "./toast";
import { ConversationsProvider, type ConversationItem } from "./conversations-store";
import { ProjectsProvider, type ProjectItem } from "./projects-store";

// Stable references, so the stores only sync when real data arrives.
const NO_CONVERSATIONS: ConversationItem[] = [];
const NO_PROJECTS: ProjectItem[] = [];

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <BootProvider>
        {(boot) => (
          <ConversationsProvider initialConversations={boot?.conversations ?? NO_CONVERSATIONS}>
            <ProjectsProvider initialProjects={boot?.projects ?? NO_PROJECTS}>
              {children}
            </ProjectsProvider>
          </ConversationsProvider>
        )}
      </BootProvider>
    </ToastProvider>
  );
}
