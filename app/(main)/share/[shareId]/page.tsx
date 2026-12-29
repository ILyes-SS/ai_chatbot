import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { UIMessage } from "ai";
import ChatMessage from "@/app/components/ChatMessage";
import { getDb } from "@/lib/db-helpers";

type Props = { params: Promise<{ shareId: string }> };

const getShare = cache(async (id: string) => {
  const db = await getDb();
  return db
    .collection<{ _id: string; title: string; messages: UIMessage[] }>("share")
    .findOne({ _id: id }, { projection: { _id: 0, title: 1, messages: 1 } });
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const share = await getShare((await params).shareId);
  // Only people who have the link should find the chat.
  return { title: share ? `${share.title} · SailorAI` : "SailorAI", robots: { index: false } };
}

export default async function SharedChatPage({ params }: Props) {
  const share = await getShare((await params).shareId);
  if (!share) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl p-4 md:p-8">
      <header className="mb-8 min-h-10 pl-12 md:pl-0">
        <h1 className="text-lg font-semibold break-words">{share.title}</h1>
        <p className="text-sm text-muted-foreground">Shared from SailorAI, read only</p>
      </header>
      <div className="flex flex-col gap-8">
        {share.messages.map((message) => <ChatMessage key={message.id} message={message} />)}
      </div>
    </div>
  );
}
