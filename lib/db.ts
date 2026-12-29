import { MongoClient, Db } from "mongodb";

if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI environment variable is not set");
}

const uri = process.env.MONGODB_URI;

let client: MongoClient;
let clientPromise: Promise<MongoClient>;

if (process.env.NODE_ENV === "development") {
  // In development, use a global variable so the MongoClient
  // is preserved across hot reloads and doesn't leak connections.
  const globalWithMongo = globalThis as typeof globalThis & {
    _mongoClient?: MongoClient;
    _mongoClientPromise?: Promise<MongoClient>;
  };

  if (!globalWithMongo._mongoClient) {
    globalWithMongo._mongoClient = new MongoClient(uri);
    globalWithMongo._mongoClientPromise = globalWithMongo._mongoClient.connect();
  }
  client = globalWithMongo._mongoClient;
  clientPromise = globalWithMongo._mongoClientPromise!;
} else {
  // In production, create a single module-scoped client.
  client = new MongoClient(uri);
  clientPromise = client.connect();
}

const db: Db = client.db("ai_chatbot");

// Every list is "mine, newest first". Creating an index that exists is a no-op.
for (const name of ["conversation", "project"]) {
  clientPromise
    .then(() => db.collection(name).createIndex({ userId: 1, updatedAt: -1 }))
    .catch((e) => console.error(`Failed to index ${name}`, e));
}

// One public link per chat.
clientPromise
  .then(() => db.collection("share").createIndex({ conversationId: 1 }, { unique: true }))
  .catch((e) => console.error("Failed to index share", e));

export { client, clientPromise, db };
