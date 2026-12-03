import { MongoClient } from "mongodb";

const shared = globalThis as typeof globalThis & { wordmeMongo?: MongoClient };

export function database() {
  const uri = process.env.MONGODB_URI;
  const name = process.env.MONGODB_DATABASE?.trim() || process.env.MONGODB_DB?.trim() || "vocabulary_app";
  if (!uri) throw new Error("MONGODB_URI is required");
  if (!/^[a-z0-9_-]{1,60}$/.test(name) || ["mathme", "admin", "local", "config"].includes(name)) {
    throw new Error("Configure a separate Wordme database");
  }
  shared.wordmeMongo ??= new MongoClient(uri, {
    maxPoolSize: 12,
    serverSelectionTimeoutMS: 4500,
    connectTimeoutMS: 4000,
    socketTimeoutMS: 8000,
    ignoreUndefined: true,
  });
  return shared.wordmeMongo.db(name);
}

export async function closeDatabase() {
  const client = shared.wordmeMongo;
  delete shared.wordmeMongo;
  await client?.close();
}
