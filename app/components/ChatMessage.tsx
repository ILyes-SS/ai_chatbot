"use client";

import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import type { FileUIPart, UIMessage } from "ai";
import { Check, Copy, PaperclipIcon, Pencil, RefreshCcw, Square, Volume2 } from "lucide-react";
import {
  Message,
  MessageContent,
  MessageActions,
  MessageAction,
} from "@/components/ai-elements/message";
import {
  Sources,
  SourcesTrigger,
  SourcesContent,
  Source,
} from "@/components/ai-elements/sources";
import { Button } from "@/components/ui/button";
import { useToast } from "@/app/stores/toast";
import type { SourceItem } from "@/types";

// The markdown renderer is most of the chat page's code, so it loads after the page is usable.
export const loadMarkdown = () => import("@/components/ai-elements/message-response");
const Markdown = lazy(loadMarkdown);

function MessageResponse({ children }: { children: string }) {
  return (
    <Suspense fallback={<div className="whitespace-pre-wrap">{children}</div>}>
      <Markdown>{children}</Markdown>
    </Suspense>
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

// ponytail: the browser picks the voice, so a reply in another language may sound off. Set `lang` if that matters.
function ReadAloudButton({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const speakingRef = useRef(false);
  const { showToast } = useToast();

  const set = (value: boolean) => {
    speakingRef.current = value;
    setSpeaking(value);
  };

  useEffect(() => () => {
    if (speakingRef.current) window.speechSynthesis.cancel();
  }, []);

  const toggle = () => {
    const synth = window.speechSynthesis;
    if (!synth) return showToast("This browser cannot read messages aloud.", "error");
    synth.cancel();
    if (speaking) return set(false);

    const words = text.replace(/```[\s\S]*?(```|$)/g, "\n").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_#`>|~]/g, "");
    // Chrome cuts off long speech, so say it one sentence at a time.
    const sentences = (words.match(/.+?(?:[.!?]\s|\n|$)/g) ?? []).filter((s) => s.trim());
    if (sentences.length === 0) return;
    sentences.forEach((sentence, i) => {
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.onerror = () => set(false);
      if (i === sentences.length - 1) utterance.onend = () => set(false);
      synth.speak(utterance);
    });
    set(true);
  };

  return (
    <MessageAction tooltip={speaking ? "Stop reading" : "Read aloud"} onClick={toggle}>
      {speaking ? <Square className="size-4" /> : <Volume2 className="size-4" />}
    </MessageAction>
  );
}

function EditForm({ text, onCancel, onSend }: { text: string; onCancel: () => void; onSend: (text: string) => void }) {
  const [value, setValue] = useState(text);
  const send = () => value.trim() && onSend(value.trim());

  return (
    <form
      className="ml-auto flex w-full max-w-2xl flex-col gap-2 rounded-2xl bg-muted p-3"
      onSubmit={(e) => { e.preventDefault(); send(); }}
    >
      <textarea
        autoFocus
        aria-label="Edit message"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        className="field-sizing-content max-h-60 min-h-12 w-full resize-none bg-transparent text-base outline-none"
      />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-muted-foreground">Replaces the messages below</span>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={!value.trim()}>Send</Button>
      </div>
    </form>
  );
}

interface ChatMessageProps {
  message: UIMessage;
  /** False while this reply is still being written. */
  showActions?: boolean;
  onEdit?: (messageId: string, text: string, files: FileUIPart[]) => void;
  onRegenerate?: () => void;
}

/** Memoized, so typing or streaming only re-renders the message that changes. */
const ChatMessage = memo(function ChatMessage({ message, showActions = true, onEdit, onRegenerate }: ChatMessageProps) {
  const [editing, setEditing] = useState(false);

  const parts = message.parts ?? [];
  const text = parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
  const files = parts.filter((p) => p.type === "file");
  const isAssistant = message.role === "assistant";

  // A reply that was stopped before its first word.
  if (isAssistant && !text && files.length === 0) return null;

  const metadata = message.metadata as { sources?: SourceItem[] } | undefined;
  const sources: SourceItem[] = isAssistant
    ? [
        ...(Array.isArray(metadata?.sources) ? metadata.sources : []),
        ...(parts.filter((p) => p.type === "source-url" || p.type === "source-document") as SourceItem[]),
      ]
    : [];

  return (
    <Message from={message.role}>
      {sources.length > 0 && (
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
      )}
      {editing && onEdit ? (
        <EditForm
          text={text}
          onCancel={() => setEditing(false)}
          onSend={(newText) => {
            setEditing(false);
            onEdit(message.id, newText, files);
          }}
        />
      ) : (
        <MessageContent>
          {parts.map((part, i) => {
            if (part.type === "text") return <MessageResponse key={i}>{part.text}</MessageResponse>;
            if (part.type !== "file") return null;
            return part.mediaType?.startsWith("image/") ? (
              <div key={i} className="mb-2 max-w-[240px]">
                <img src={part.url} alt={part.filename || "Attachment"} className="rounded-lg border border-border/50 object-cover w-full h-auto" />
              </div>
            ) : (
              <div key={i} className="mb-2 max-w-[240px] flex items-center gap-2 p-2 rounded-lg border border-border/50 bg-muted/50 text-xs text-muted-foreground">
                <PaperclipIcon className="size-4 shrink-0" />
                <span className="truncate">{part.filename || "Attachment"}</span>
              </div>
            );
          })}
        </MessageContent>
      )}
      {showActions && !editing && (isAssistant || onEdit) && (
        <MessageActions className={isAssistant ? "mt-2 px-1" : "justify-end px-1"}>
          <CopyButton text={text} />
          {isAssistant && <ReadAloudButton text={text} />}
          {onEdit && !isAssistant && (
            <MessageAction tooltip="Edit message" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
            </MessageAction>
          )}
          {onRegenerate && (
            <MessageAction tooltip="Regenerate response" onClick={onRegenerate}>
              <RefreshCcw className="size-4" />
            </MessageAction>
          )}
        </MessageActions>
      )}
    </Message>
  );
});

export default ChatMessage;
