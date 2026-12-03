import { budget, metric } from "@/src/lib/operational";
import type { NextRequest } from "next/server";
import { offlineWordLimit, type OfflineSnapshot } from "@/src/features/offline/contracts";
import { offlineLibrary } from "@/src/features/vocabulary/repository";
import { authorize, offlineScope, response } from "@/src/lib/session";

export async function GET(request: NextRequest) {
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const limited = budget("offline");
  if (limited) return limited;
  try {
    const syncedAt = Date.now();
    const library = await offlineLibrary(auth.ownerId, offlineWordLimit);
    metric("offline", syncedAt, 200, library.words.length);
    return response<OfflineSnapshot>({
      scope: offlineScope(auth.ownerId), expiresAt: auth.expiresAt, syncedAt, ...library,
    });
  } catch {
    return response({ message: "Couldn’t prepare the offline library." }, 503);
  }
}
