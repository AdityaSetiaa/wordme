import type { NextRequest } from "next/server";
import { discover } from "@/src/features/vocabulary/discovery";
import { dailyKey, getSettings, readDaily, storeDaily } from "@/src/features/vocabulary/repository";
import { authorize, mutationAllowed, response } from "@/src/lib/session";
import type { WordView } from "@/src/features/vocabulary/account-types";

const pending = new Map<string, Promise<WordView | null>>();

export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  try {
    const settings = await getSettings(auth.ownerId);
    const key = dailyKey(settings);
    const current = await readDaily(auth.ownerId, key);
    if (current) return response({ view: current });
    if (!settings.enabled.length || !settings.styles.length || !settings.difficulties.length) return response({ view: null });
    const pendingKey = JSON.stringify([auth.ownerId, key]);
    let lookup = pending.get(pendingKey);
    if (!lookup) {
      lookup = (async () => {
        const result = await discover({ mode: "random", settings, seen: [] });
        return result.status === "ok" && dailyKey(await getSettings(auth.ownerId)) === key
          ? storeDaily(auth.ownerId, key, result.word) : null;
      })().finally(() => pending.delete(pendingKey));
      pending.set(pendingKey, lookup);
    }
    return response({ view: await lookup });
  } catch {
    return response({ message: "Couldn’t load the word of the day." }, 503);
  }
}
