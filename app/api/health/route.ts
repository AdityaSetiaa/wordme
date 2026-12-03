import { connection } from "next/server";
import { database } from "@/src/lib/db";
import { authReady, response } from "@/src/lib/session";

export async function GET() {
  await connection();
  if (!authReady() && (process.env.NODE_ENV !== "development" || process.env.WORDME_LOCAL_OWNER !== "true")) {
    return response({ ready: false }, 503);
  }
  try {
    await database().command({ ping: 1 });
    return response({ ready: true });
  } catch {
    return response({ ready: false }, 503);
  }
}
