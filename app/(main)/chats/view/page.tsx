"use client";

import { lazy, Suspense, useState, useEffect } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage, type FileUIPart } from "ai";
import { usePathname } from "next/navigation";
import { PaperclipIcon, ChevronDown, BrainIcon, GlobeIcon, RefreshCcw, Copy, Check } from "lucide-react";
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
  Message,
  MessageContent,
  MessageActions,
  MessageAction,
} from "@/components/ai-elements/message";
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
  Sources,
  SourcesTrigger,
  SourcesContent,
  Source,
} from "@/components/ai-elements/sources";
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
import { useToast } from "@/app/stores/toast";
import type { Conversation as ConversationType, SourceItem } from "@/types";

import { usePromptInputAttachments } from "@/components/ai-elements/prompt-input";

// The markdown renderer is most of this page's code, so it loads after the page is usable.
const loadMarkdown = () => import("@/components/ai-elements/message-response");
const Markdown = lazy(loadMarkdown);

function MessageResponse({ children }: { children: string }) {
  return (
    <Suspense fallback={<div className="whitespace-pre-wrap">{children}</div>}>
      <Markdown>{children}</Markdown>
    </Suspense>
  );
}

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

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <MessageAction
      tooltip={copied ? "Copied!" : "Copy message"}
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check className="size-4 text-green-500" /> : <Copy className="size-4" />}
    </MessageAction>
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

  const { messages, setMessages, status, sendMessage, regenerate } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onFinish: () => {
      refresh();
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

      const activeProject = conversation?.projectId 
        ? projects.find((p) => p._id === conversation.projectId) 
        : null;

      openedChats.add(chatId);
      await whenCreated(chatId);
      sendMessage({
        text: message.text || "",
        files: validFiles as FileUIPart[],
      }, {
        body: { 
          chatId, 
          model, 
          useThinking, 
          useWebSearch,
          projectContext: activeProject?.context
        }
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
                  <Message from={message.role} key={message.id}>
                    {message.role === "assistant" && (
                      (() => {
                        const metadata = message.metadata as Record<string, unknown> | undefined;
                        const metadataSources = (Array.isArray(metadata?.sources) ? metadata.sources : []) as SourceItem[];
                        const partSources = (message.parts?.filter(p => 
                            p.type === "source-url" || 
                            p.type === "source-document"
                          ) ?? []) as SourceItem[];
                        const sources: SourceItem[] = [...metadataSources, ...partSources];
                        if (sources.length === 0) return null;
                        return (
                          <Sources className="mt-2 px-4">
                            <SourcesTrigger count={sources.length} />
                            <SourcesContent>
                              {sources.map((source, idx) => (
                                <Source 
                                  key={idx} 
                                  href={source.url || source.uri || ""} 
                                  title={source.title || source.url || source.uri || "Source"} 
                                />
                              ))}
                            </SourcesContent>
                          </Sources>
                        );
                      })()
                    )}
                    <MessageContent>
                      {message.parts?.map((part, i) => {
                        const key = `${message.id}-part-${i}`;
                        if (part.type === "text") {
                          return (
                            <MessageResponse key={key}>
                              {part.text}
                            </MessageResponse>
                          );
                        }
                        if (part.type === "file") {
                          const isImage = part.mediaType?.startsWith('image/');
                          const url = part.url;
                          
                          if (isImage) {
                            return (
                              <div key={key} className="mb-2 max-w-[240px]">
                                <img src={url} alt="Attachment" className="rounded-lg border border-border/50 object-cover w-full h-auto" />
                              </div>
                            );
                          } else {
                            return (
                              <div key={key} className="mb-2 max-w-[240px] flex items-center gap-2 p-2 rounded-lg border border-border/50 bg-muted/50 text-xs text-muted-foreground">
                                <PaperclipIcon className="size-4 shrink-0" />
                                <span className="truncate">{part.filename || "Attachment"}</span>
                              </div>
                            );
                          }
                        }
                        return null;
                      }) || (
                        // Fallback: extract text content from parts
                        <MessageResponse key={`${message.id}-fallback`}>
                          {message.parts?.filter((p): p is { type: 'text'; text: string } => p.type === 'text').map(p => p.text).join('\n') || ""}
                        </MessageResponse>
                      )}
                    </MessageContent>
                    {message.role === "assistant" && status !== "streaming" && (
                      <MessageActions className="mt-2 px-1">
                        <CopyButton 
                          text={
                            message.parts?.map(p => p.type === "text" ? p.text : "").join("\n") 
                            || ""
                          } 
                        />
                        {messages[messages.length - 1].id === message.id && (
                          <MessageAction 
                            tooltip="Regenerate response" 
                            onClick={() => regenerate({ body: { chatId, model, useThinking, useWebSearch } })}
                          >
                            <RefreshCcw className="size-4" />
                          </MessageAction>
                        )}
                      </MessageActions>
                    )}
                  </Message>
                ))
              )}
              {waiting && (
                <div role="status" aria-label="SailorAI is thinking">
                  <img src="/art/sailing.svg" alt="" width={96} height={44} />
                </div>
              )}
            </ConversationContent>
            <ConversationScrollButton className="bg-primary text-white" />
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
              status={status === "streaming" ? "streaming" : "ready"}
              className="hover:bg-muted hover:text-foreground font-bold transition-all shadow-none size-8 p-0 flex items-center justify-center rounded-full"
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
  );
}
