"use client";

import { useState } from "react";
import {
  MoreVertical,
  Star,
  Pencil,
  FolderInput,
  Download,
  Trash2,
} from "lucide-react";
import { useConversations } from "@/app/stores/conversations-store";
import { useProjects } from "@/app/stores/projects-store";
import { useToast } from "@/app/stores/toast";
import MoveChatModal from "./MoveChatModal";
import DeleteChatModal from "./DeleteChatModal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Conversation } from "@/types";

interface ChatActionsMenuProps {
  conversation: Conversation;
  /** Called when the user selects "Rename" from the dropdown */
  onRename?: () => void;
  /** Called after the conversation is deleted */
  onDelete?: () => void;
  /** Custom trigger element. Defaults to a MoreVertical icon button. */
  trigger?: React.ReactNode;
  /** Content alignment for the dropdown. Defaults to "end". */
  align?: "start" | "center" | "end";
  /** Called when the dropdown open state changes */
  onOpenChange?: (isOpen: boolean) => void;
}

export default function ChatActionsMenu({
  conversation,
  onRename,
  onDelete,
  trigger,
  align = "end",
  onOpenChange,
}: ChatActionsMenuProps) {
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const { optimisticUpdateConversation, optimisticDeleteConversation } = useConversations();
  const { projects } = useProjects();
  const { showToast } = useToast();

  const handleDownload = async () => {
    try {
      const res = await fetch(`/api/chats/${conversation._id}`);
      if (!res.ok) throw new Error();
      const { title, messages = [] }: Conversation = await res.json();
      if (messages.length === 0) return showToast("This chat has no messages yet.", "error");

      const { messagesToMarkdown } = await import("@/components/ai-elements/conversation");
      const url = URL.createObjectURL(
        new Blob([`# ${title}\n\n${messagesToMarkdown(messages)}\n`], { type: "text/markdown" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title.replace(/[\\/:*?"<>|]/g, "-")}.md`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast("Failed to download this chat.", "error");
    }
  };

  const handleTogglePin = () => {
    // Optimistic: conversation moves between Pinned/Recent instantly
    optimisticUpdateConversation(conversation._id, { pinned: !conversation.pinned });
  };

  const handleDelete = () => {
    // Optimistic: conversation vanishes from sidebar instantly
    optimisticDeleteConversation(conversation._id);
    setShowDeleteModal(false);
    onDelete?.();
  };

  return (
    <>
      <DropdownMenu onOpenChange={onOpenChange}>
        <DropdownMenuTrigger asChild>
          {trigger ?? (
            <button className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
              <MoreVertical className="size-4" />
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-48">
          <DropdownMenuItem onClick={handleTogglePin}>
            <Star className={`mr-2 size-4 ${conversation.pinned ? "fill-primary text-primary" : ""}`} />
            {conversation.pinned ? "Unstar" : "Star"}
          </DropdownMenuItem>
          {onRename && (
            <DropdownMenuItem onClick={onRename}>
              <Pencil className="mr-2 size-4" />
              Rename
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setShowMoveModal(true)}>
            <FolderInput className="mr-2 size-4" />
            {conversation.projectId ? "Change project" : "Add to project"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleDownload}>
            <Download className="mr-2 size-4" />
            Download
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => setShowDeleteModal(true)}
            className=" text-red-600 focus:text-red-500 focus:bg-red-500/15"
          >
            <Trash2 className="mr-2 size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <MoveChatModal
        isOpen={showMoveModal}
        onClose={() => setShowMoveModal(false)}
        conversation={conversation}
        projects={projects}
      />
      <DeleteChatModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDelete}
        title={conversation.title}
        isPending={false}
      />
    </>
  );
}
