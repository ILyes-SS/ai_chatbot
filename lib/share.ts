import type { UIMessage } from "ai";
import type { SourceItem } from "@/types";

/**
 * The part of a chat that is safe to show to anyone with the link: words, attachments and web sources.
 * Reasoning and provider data stay private, and only inline files are kept, because
 * messages come from the browser and could point anywhere.
 */
export function toPublicMessages(messages: UIMessage[]): UIMessage[] {
  return messages.map(({ id, role, parts, metadata }) => {
    const sources = ((metadata as { sources?: SourceItem[] } | undefined)?.sources ?? [])
      .filter((s) => /^https?:\/\//i.test(s.url ?? ""))
      .map(({ url, title }) => ({ url, title }));
    return {
      id,
      role,
      parts: (parts ?? []).flatMap((p): UIMessage["parts"] => {
        if (p.type === "text") return [{ type: "text", text: p.text }];
        if (p.type === "file" && p.url.startsWith("data:")) {
          return [{ type: "file", mediaType: p.mediaType, filename: p.filename, url: p.url }];
        }
        return [];
      }),
      metadata: { sources },
    };
  });
}
