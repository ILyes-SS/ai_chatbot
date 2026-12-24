import { streamText, generateText, type UIMessage, type UIMessagePart, convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { updateConversation, getConversationById } from "@/actions/conversations";
import { createGoogleGenerativeAI, google } from "@ai-sdk/google";
import type { SourceItem } from "@/types";
import { auth } from "@/lib/auth";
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
  
  const normalizedMessages = messages.map(msg => ({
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

  const result = streamText({
    model: gateway(modelToUse),
    messages: await convertToModelMessages(normalizedMessages),
    system: systemPrompt,
    tools,
    providerOptions,
    onFinish: async (event) => {
      const lastUserMessage = messages[messages.length - 1];
      console.log("event");
      console.dir(event, {depth: null});

      try {
        const providerMeta = event.providerMetadata as Record<string, Record<string, unknown>> | undefined;
        const googleMeta = providerMeta?.google;
        const groundingMetadata = googleMeta?.groundingMetadata;
        
        const modelMessage: UIMessage = { 
          id: event.response.id,
          role: "assistant", 
          parts: event.response.messages.flatMap(m => m.content as UIMessage["parts"]),
          metadata: {
            groundingMetadata,
            sources: (event.sources ?? []) as SourceItem[]
          }
        };

        // console.log("modelMessage");
        // console.dir(modelMessage, {depth: null});

        const existingConv = await getConversationById(chatId);
        let mergedMessages: UIMessage[] = [lastUserMessage, modelMessage];
        let newTitle: string | undefined = undefined;

        if (existingConv.success && existingConv.data) {
          const existingMessages = (existingConv.data.messages ?? []) as UIMessage[];
          const userMsgIndex = existingMessages.findIndex((m) => m.id === lastUserMessage.id);
          
          if (userMsgIndex !== -1) {
            // Regeneration/Edit: Truncate existing and append new
            const msgs = [...existingMessages];
            msgs.splice(userMsgIndex, msgs.length - userMsgIndex, lastUserMessage, modelMessage);
            mergedMessages = msgs;
          } else {
            // Normal message: Append
            mergedMessages = [...existingMessages, lastUserMessage, modelMessage];
            
            if (existingMessages.length === 0 && existingConv.data.title === "New Chat") {
              try {
                let textContent = "";
                if (lastUserMessage.parts) {
                  textContent = lastUserMessage.parts.filter((p): p is { type: 'text'; text: string } => p.type === 'text').map((p) => p.text).join(" ");
                }
                console.log("Generating title for prompt: ", textContent);
                if (textContent) {
                  const titleResult = await generateText({
                    model: gateway(modelToUse),
                    prompt: `Generate a short, concise title (max 5 words) summarizing this chat prompt. Do not use quotes, punctuation at the end, or any prefixes. Prompt: "${textContent}"`
                  });
                  newTitle = titleResult.text.trim();
                  console.log("Generated Title:", newTitle);
                }
              } catch (e) {
                console.error("Failed to generate title", e);
              }
            }
          }
        }

        await updateConversation(chatId, {
          messages: mergedMessages,
          ...(newTitle ? { title: newTitle } : {}),
        }, { overwriteMessages: true });
      } catch (e) {
        console.error("Failed to save conversation messages", e);
      }
    },
  });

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
