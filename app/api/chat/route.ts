import { streamText, generateText, type UIMessage, convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, generateId } from "ai";
import { after } from "next/server";
import { ObjectId } from "mongodb";
import { createGoogleGenerativeAI, google } from "@ai-sdk/google";
import type { SourceItem } from "@/types";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";

export const maxDuration = 30;

// Initialize the gateway
const gateway = createGoogleGenerativeAI({
  apiKey: process.env.GOOGLE_API_KEY,
});

const GUEST_DAILY_MESSAGES = 20;

/** Counts a guest message. Keyed by IP, since a new guest session is free to create. */
async function isOverGuestLimit(req: Request) {
  // ponytail: Vercel sets this header itself; behind another host, make sure the proxy overwrites it.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const key = `guest-messages:${new Date().toISOString().slice(0, 10)}:${ip}`;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, 60 * 60 * 24);
  return count > GUEST_DAILY_MESSAGES;
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return new Response("Start a new chat to send messages.", { status: 401 });
  }
  if (session.user.isAnonymous && (await isOverGuestLimit(req))) {
    return new Response("You've used today's free guest messages. Sign in to keep chatting.", { status: 429 });
  }

  const { messages, chatId, model, useThinking, useWebSearch, projectContext }: { messages: UIMessage[]; chatId: string; model?: string; useThinking?: boolean; useWebSearch?: boolean; projectContext?: string } = await req.json();
  
  // A reply stopped before its first word has nothing to send, and Gemini rejects empty messages.
  const normalizedMessages = messages.filter(msg => msg.parts?.some(p => p.type === "text" || p.type === "file")).map(msg => ({
    ...msg,
    parts: msg.parts?.map(part => {
      if (part.type === "file" && typeof part.url === "string" && part.url.startsWith("data:")) {
        // The Google API strictly requires bare base64 for inlineData, without the data URL prefix
        const base64Data = part.url.split(",")[1];
        return { ...part, url: base64Data };
      }
      return part;
    })
  }));
  const tools = useWebSearch 
    ? { google_search: google.tools.googleSearch({}) } 
    : undefined;
    const providerOptions = useThinking 
    ? {
        google: {
          thinkingConfig: {
            thinkingBudget: 1024, 
          },
        },
      }
    : undefined;
  const modelToUse = model || "gemini-2.5-flash-lite";

  const systemPrompt = projectContext 
    ? `You are a helpful AI assistant. The user has provided the following project context for this conversation:\n\n<project_context>\n${projectContext}\n</project_context>\n\nPlease keep this context in mind when answering questions or generating code.`
    : "You are a helpful AI assistant.";

  // Written while the reply streams, so the reply does not have to wait for it.
  const firstText = messages.length === 1
    ? messages[0].parts?.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim()
    : "";
  const titlePromise = firstText
    ? generateText({
        model: gateway(modelToUse),
        prompt: `Generate a short, concise title (max 5 words) summarizing this chat prompt. Do not use quotes, punctuation at the end, or any prefixes. Prompt: "${firstText}"`,
      }).then((r) => r.text.trim() || undefined, (e) => {
        console.error("Failed to generate title", e);
        return undefined;
      })
    : undefined;

  // Uses the session read above: once the browser hangs up, Next.js no longer allows reading headers.
  const save = async (reply?: UIMessage) => {
    try {
      const mine = { _id: new ObjectId(chatId), userId: session.user.id };
      const chat = await db.collection("conversation").findOne(mine, { projection: { title: 1, messages: 1 } });
      if (!chat) return;

      const lastUserMessage = messages[messages.length - 1];
      const existingMessages = (chat.messages ?? []) as UIMessage[];
      const userMsgIndex = existingMessages.findIndex((m) => m.id === lastUserMessage.id);
      const newTitle = existingMessages.length === 0 && chat.title === "New Chat" ? await titlePromise : undefined;

      await db.collection("conversation").updateOne(mine, {
        $set: {
          messages: [
            // Regeneration/Edit: drop the old message and everything after it
            ...(userMsgIndex === -1 ? existingMessages : existingMessages.slice(0, userMsgIndex)),
            lastUserMessage,
            ...(reply ? [reply] : []),
          ],
          updatedAt: new Date(),
          ...(newTitle ? { title: newTitle.slice(0, 200) } : {}),
        },
      });
    } catch (e) {
      console.error("Failed to save conversation messages", e);
    }
  };

  // Keeps the function alive until the chat is saved, also when the browser hangs up.
  let settled = () => {};
  const saved = new Promise<void>((resolve) => { settled = resolve; });
  after(() => saved);

  let partialText = "";
  const result = streamText({
    model: gateway(modelToUse),
    messages: await convertToModelMessages(normalizedMessages),
    system: systemPrompt,
    tools,
    providerOptions,
    abortSignal: req.signal,
    onChunk: ({ chunk }) => {
      if (chunk.type === "text-delta") partialText += chunk.text;
    },
    onFinish: async (event) => {
      const providerMeta = event.providerMetadata as Record<string, Record<string, unknown>> | undefined;
      await save({
        id: event.response.id,
        role: "assistant",
        parts: event.response.messages.flatMap(m => m.content as UIMessage["parts"]),
        metadata: {
          groundingMetadata: providerMeta?.google?.groundingMetadata,
          sources: (event.sources ?? []) as SourceItem[]
        }
      });
      settled();
    },
    // The user pressed stop or left: keep what was written so far.
    onAbort: async () => {
      await save(partialText
        ? { id: generateId(), role: "assistant", parts: [{ type: "text", text: partialText }] }
        : undefined);
      settled();
    },
    onError: ({ error }) => {
      console.error(error);
      settled();
    },
  });
  // Reads the reply to its end even if the browser is gone, so it always gets saved.
  void result.consumeStream();

  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: async ({ writer }) => {
        writer.merge(result.toUIMessageStream({sendReasoning:true}));
        
        const sources = await result.sources;
        if (sources && sources.length > 0) {
          // Sources are written as custom data parts for the UI
          for (const source of sources) {
            writer.write({
              type: 'source-url',
              sourceId: `source-${Date.now()}`,
              url: (source as SourceItem).url || '',
              title: (source as SourceItem).title,
            });
          }
        }
      },
    }),
  });
}
