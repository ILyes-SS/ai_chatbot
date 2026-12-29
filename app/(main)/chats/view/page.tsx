"use client";

import { useCallback, useState, useEffect } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage, type FileUIPart } from "ai";
import { usePathname } from "next/navigation";
import { PaperclipIcon, ChevronDown, BrainIcon, GlobeIcon } from "lucide-react";
import {
  ModelSelector,
  ModelSelectorContent,
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorInput,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorLogo,
  ModelSelectorName,
  ModelSelectorTrigger,
} from "@/components/ai-elements/model-selector";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  PromptInput,
  type PromptInputMessage,
  PromptInputTextarea,
  PromptInputSubmit,
  PromptInputProvider,
  PromptInputActionAddAttachments,
  PromptInputActionAddScreenshot,
  useProviderAttachments,
  PromptInputBody,
  PromptInputFooter,
  PromptInputTools,
  PromptInputButton,
} from "@/components/ai-elements/prompt-input";
import { SpeechInput } from "@/components/ai-elements/speech-input";
import {
  Attachments,
  Attachment,
  AttachmentPreview,
  AttachmentRemove,
} from "@/components/ai-elements/attachments";
import {
  Suggestions,
  Suggestion,
} from "@/components/ai-elements/suggestion";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { takeChat, useBoot } from "@/app/stores/boot";
import { useConversations } from "@/app/stores/conversations-store";
import { useProjects } from "@/app/stores/projects-store";
import Logo from "@/app/components/Logo";
import ChatHeader from "@/app/components/ChatHeader";
import ChatMessage, { loadMarkdown } from "@/app/components/ChatMessage";
import { useToast } from "@/app/stores/toast";
import type { Conversation as ConversationType } from "@/types";

import { usePromptInputAttachments } from "@/components/ai-elements/prompt-input";

function AttachmentsDisplay() {
  const { files, remove } = usePromptInputAttachments();
  if (!files || files.length === 0) return null;
  return (
    <Attachments variant="grid" className="px-4 pt-3 pb-0 bg-card">
      {files.map((file) => (
        <Attachment key={file.id} data={file} onRemove={() => remove(file.id)}>
          <AttachmentPreview />
          <AttachmentRemove />
        </Attachment>
      ))}
    </Attachments>
  );
}

  const availableModels = [
    { id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash Lite", provider: "google" },
    { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", provider: "google" },
  ];

  const initialSuggestions = [
    "How can you help me today?",
    "Tell me a joke",
    "Tell me a fun fact",
    "What are some good productivity tips?",
  ];

/** Chats that got a message in this tab, so they must be loaded when reopened. */
const openedChats = new Set<string>();

/** Serves every /chats/<id> address (see the rewrites in next.config.ts). */
export default function ChatPage() {
  const chatId = usePathname().split("/").pop() ?? "";
  return <Chat key={chatId} chatId={chatId} />;
}

function Chat({ chatId }: { chatId: string }) {
  const { refresh } = useBoot();
  const { conversations, whenCreated } = useConversations();

  const [model, setModel] = useState("gemini-2.5-flash-lite");
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [useThinking, setUseThinking] = useState(false);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const { showToast } = useToast();

  const { messages, setMessages, status, sendMessage, regenerate, stop } = useChat({
    // Draw at most 20 times a second, however fast the words arrive.
    experimental_throttle: 50,
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onFinish: ({ isAbort }) => {
      // After a stop, the server still has to save the chat and its title.
      setTimeout(refresh, isAbort ? 1500 : 0);
    },
    onError: (error) => {
      if (error.message?.toLowerCase().includes("quota") || error.message?.includes("429")) {
        showToast("You exceeded your quota. You cannot send requests right now. Please retry in " + Number(error.message.split('Please retry in ')[1].slice(0, -2)).toFixed(1) + " seconds", "error");
      } else {
        showToast(error.message || "An error occurred.", "error");
      }
    }
  });

  const lastMessage = messages[messages.length - 1];
  const busy = status === "submitted" || status === "streaming";
  // From sending until the first words of the reply arrive.
  const waiting = status === "submitted" ||
    (status === "streaming" && !lastMessage?.parts.some((p) => p.type === "text" && p.text));

  const [input, setInput] = useState("");
  // A chat created in this tab is empty, so there is nothing to load.
  const isNew = whenCreated(chatId) !== undefined && !openedChats.has(chatId);
  const [loading, setLoading] = useState(!isNew);
  const [loadedConversation, setLoadedConversation] = useState<ConversationType | null>(null);
  const conversation = conversations.find((c) => c._id === chatId) ?? loadedConversation;
  const { projects } = useProjects();
  const projectContext = conversation?.projectId
    ? projects.find((p) => p._id === conversation.projectId)?.context
    : undefined;

  const handleRegenerate = useCallback(() => {
    regenerate({ body: { chatId, model, useThinking, useWebSearch, projectContext } });
  }, [regenerate, chatId, model, useThinking, useWebSearch, projectContext]);

  const handleEdit = useCallback((messageId: string, text: string, files: FileUIPart[]) => {
    openedChats.add(chatId);
    sendMessage(
      { text, files, messageId },
      { body: { chatId, model, useThinking, useWebSearch, projectContext } },
    );
  }, [sendMessage, chatId, model, useThinking, useWebSearch, projectContext]);

  useEffect(() => {
    void loadMarkdown();
  }, []);

  useEffect(() => {
    if (!loading) return;
    let active = true;
    // A chat created in this tab may still be on its way to the server.
    Promise.resolve(whenCreated(chatId))
      .then(() => takeChat(chatId))
      .then((chat) => {
        if (!active || !chat) return;
        setLoadedConversation(chat);
        setMessages(chat.messages ?? []);
      })
      .catch((e) => console.error("Failed to load conversation:", e))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [chatId, loading, setMessages, whenCreated]);

  const handleSubmit = async (message: PromptInputMessage) => {
    if (message.text.trim() || message.files?.length > 0) {
      const filesToAttach = await Promise.all(
        (message.files || []).map(async (f) => {
          let url = f.url;
          if (typeof url === "string" && url.startsWith("blob:")) {
            const res = await fetch(url);
            const blob = await res.blob();
            url = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result as string);
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
          } 
          
          return {
            type: "file" as const,
            mediaType: f.mediaType || "application/octet-stream",
            filename: f.filename || "attachment",
            url: url,
          };
        })
      );
      
      const validFiles = filesToAttach.filter(Boolean);

      openedChats.add(chatId);
      await whenCreated(chatId);
      sendMessage({
        text: message.text || "",
        files: validFiles as FileUIPart[],
      }, {
        body: { chatId, model, useThinking, useWebSearch, projectContext }
      });
      setInput("");
    }
  };

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <div className="animate-[spin_2.5s_linear_infinite] motion-reduce:animate-none"><Logo size={48} className="mb-0" /></div>
      </div>
    );
  }

  return (
      <div className="flex flex-col h-full w-full max-w-5xl mx-auto p-4 md:p-6 lg:p-8">
        <div className="flex-1  overflow-hidden relative  bg-background flex flex-col">
          {conversation && <ChatHeader conversation={conversation} />}
          {/* Header for Model Selector */}
          <div className="py-2 pt-0 md:h-14 border-b border-border/40 flex items-center px-2 md:px-4 bg-muted/10 shrink-0">
            <ModelSelector open={selectorOpen} onOpenChange={setSelectorOpen}>
              <ModelSelectorTrigger asChild>
                <Button variant="ghost" size="sm" className="h-6 md:h-9 px-2 md:px-3 text-muted-foreground hover:text-foreground rounded-lg text-xs md:text-sm font-medium border border-border/50 bg-background/50 hover:bg-muted shadow-sm">
                  <span className="truncate max-w-[100px] md:max-w-[150px]">
                    {availableModels.find((m) => m.id === model)?.name || "Select Model"}
                  </span>
                  <ChevronDown className="ml-1 md:ml-2 size-3 md:size-4 opacity-50 shrink-0" />
                </Button>
              </ModelSelectorTrigger>
              <ModelSelectorContent>
                <ModelSelectorInput placeholder="Search models..." />
                <ModelSelectorList>
                  <ModelSelectorEmpty>No models found.</ModelSelectorEmpty>
                  <ModelSelectorGroup>
                    {availableModels.map((m) => (
                      <ModelSelectorItem
                        key={m.id}
                        value={m.id}
                        onSelect={(val) => {
                          setModel(val === m.id.toLowerCase() ? m.id : val);
                          setSelectorOpen(false);
                        }}
                      >
                        <ModelSelectorLogo provider={m.provider} />
                        <ModelSelectorName>{m.name}</ModelSelectorName>
                      </ModelSelectorItem>
                    ))}
                  </ModelSelectorGroup>
                </ModelSelectorList>
              </ModelSelectorContent>
            </ModelSelector>
          </div>
          <Conversation className="flex-1 ">
            <ConversationContent className="px-4 py-6 md:px-8 ">
              {messages.length === 0 ? (
                <ConversationEmptyState
                  icon={<img src="/art/bottle.svg" alt="" width={234} height={171} className="max-sm:w-44" />}
                  title="Start a new conversation"
                  description="Type a message below to begin chatting with Gemini"
                />
              ) : (
                // The boat below stands in for a reply that has no words yet.
                (waiting && lastMessage?.role === "assistant" ? messages.slice(0, -1) : messages).map((message) => (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    showActions={!(busy && message === lastMessage)}
                    onEdit={busy ? undefined : handleEdit}
                    onRegenerate={!busy && message === lastMessage && message.role === "assistant" ? handleRegenerate : undefined}
                  />
                ))
              )}
              {waiting && (
                <div role="status" aria-label="SailorAI is thinking">
                  <img src="/art/sailing.svg" alt="" width={96} height={44} />
                </div>
              )}
            </ConversationContent>
            <ConversationScrollButton className="bg-primary text-primary-foreground" />
          </Conversation>
        </div>

        <PromptInput
          onSubmit={handleSubmit}
          className="w-full relative bg-card  shadow-[0_1px_3px_rgba(0,0,0,0.12),0_1px_2px_rgba(0,0,0,0.24)] rounded-xl  flex flex-col pt-4 max-sm:pt-1 px-1"
        >
          {messages.length === 0 && (
            <Suggestions className="px-4 pb-2 max-sm:pb-1">
              {initialSuggestions.map((suggestion) => (
                <Suggestion
                  key={suggestion}
                  suggestion={suggestion}
                  onClick={(s) => handleSubmit({ text: s, files: [] })}
                />
              ))}
            </Suggestions>
          )}
          <AttachmentsDisplay />
          <PromptInputBody className="px-4">
            <PromptInputTextarea
              value={input}
              placeholder="Ask me anything..."
              onChange={(e) => setInput(e.currentTarget.value)}
              // Keep the draft while a reply is being written.
              onKeyDown={(e) => { if (busy && e.key === "Enter" && !e.shiftKey) e.preventDefault(); }}
              className="resize-none font-medium"
            />
          </PromptInputBody>
          <PromptInputFooter className="px-4 pb-4 max-sm:pb-2">
            <PromptInputTools>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-8 rounded-full text-muted-foreground transition-colors hover:text-foreground">
                    <PaperclipIcon className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <PromptInputActionAddAttachments />
                </DropdownMenuContent>
              </DropdownMenu>

              <PromptInputButton
                onClick={() => setUseThinking(!useThinking)}
                variant={useThinking ? "default" : "ghost"}
                className="rounded-full"
              >
                <BrainIcon size={16} />
                <span className="sr-only sm:not-sr-only">Thinking</span>
              </PromptInputButton>

              <PromptInputButton
                onClick={() => setUseWebSearch(!useWebSearch)}
                variant={useWebSearch ? "default" : "ghost"}
                className="rounded-full"
              >
                <GlobeIcon size={16} />
                <span className="sr-only sm:not-sr-only">Search</span>
              </PromptInputButton>

              <SpeechInput
                onTranscriptionChange={(text) => setInput(prev => prev ? prev + " " + text : text)}
                variant="ghost"
                size="icon"
                className="size-8 rounded-full text-surface transition-colors hover:text-foreground hover:bg-muted"
              />
            </PromptInputTools>

            <PromptInputSubmit
              status={busy ? "streaming" : "ready"}
              onStop={stop}
              className="hover:bg-muted hover:text-foreground font-bold transition-all shadow-none size-8 p-0 flex items-center justify-center rounded-full"
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
  );
}
