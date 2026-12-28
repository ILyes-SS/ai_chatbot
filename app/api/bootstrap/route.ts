import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/** Everything the app shell needs, in one request. Pages themselves are static. */
export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return Response.json({ user: null, conversations: [], projects: [] });

  const mine = { userId: session.user.id };
  const [conversations, projects] = await Promise.all([
    // Messages hold whole attachments, so the list must never load them.
    db.collection("conversation")
      .find(mine, { projection: { title: 1, pinned: 1, projectId: 1, createdAt: 1, updatedAt: 1 } })
      .sort({ updatedAt: -1 })
      .toArray(),
    db.collection("project").find(mine, { projection: { userId: 0 } }).sort({ updatedAt: -1 }).toArray(),
  ]);

  const { name, email, image, isAnonymous } = session.user;
  return Response.json({ user: isAnonymous ? null : { name, email, image }, conversations, projects });
}
