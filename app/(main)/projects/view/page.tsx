"use client";

import { notFound, usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useBoot } from "@/app/stores/boot";
import { useConversations } from "@/app/stores/conversations-store";
import { useProjects } from "@/app/stores/projects-store";
import ProjectDetails from "./ProjectDetails";

/** Serves every /projects/<id> address (see the rewrites in next.config.ts). */
export default function ProjectPage() {
  const projectId = usePathname().split("/").pop();
  const { boot } = useBoot();
  const { projects } = useProjects();
  const { conversations } = useConversations();
  const project = projects.find((p) => p._id === projectId);

  if (!project) {
    // The store takes in boot data one render after it arrives, so look at the data itself.
    if (boot && !boot.projects.some((p) => p._id === projectId)) notFound();
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface p-8 md:p-12 lg:px-24 w-full">
      <ProjectDetails
        project={project}
        conversations={conversations.filter((c) => c.projectId === projectId)}
      />
    </div>
  );
}
