import { getConversationById } from "@/actions/conversations";

export async function GET(_req: Request, { params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = await params;
  const result = await getConversationById(chatId);
  return result.success
    ? Response.json(result.data)
    : Response.json({ error: result.error }, { status: 404 });
}
