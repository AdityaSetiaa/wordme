import { vocabularyDefaults } from "@/src/lib/environment";
import { budget, metric } from "@/src/lib/operational";
import type { NextRequest } from "next/server";
import { isDifficulty, isDiscoveryCategory, isStyle } from "@/src/features/vocabulary/catalog";
import { discover } from "@/src/features/vocabulary/discovery";
import { getSettings, recordSeen, seenIds, viewWord } from "@/src/features/vocabulary/repository";
import { authorize, mutationAllowed, readPayload, response } from "@/src/lib/session";

export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ status: "error" }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const limited = budget("discover");
  if (limited) return limited;
  const { mode, difficulty, style } = await readPayload(request) ?? {};
  if ((mode !== "random" && !isDiscoveryCategory(mode)) ||
      (difficulty !== undefined && difficulty !== "mixed" && !isDifficulty(difficulty)) || (style !== undefined && !isStyle(style))) {
    return response({ status: "error" }, 400);
  }
  const started = Date.now();
  try {
    const { difficulty: configured, skipDuplicates } = vocabularyDefaults();
    const [settings, seen] = await Promise.all([getSettings(auth.ownerId), seenIds(auth.ownerId, !skipDuplicates)]);
    const level = difficulty === "mixed" ? undefined : difficulty ??
      (configured !== "mixed" && settings.difficulties.includes(configured) ? configured : undefined);
    const deadline = Date.now() + 40_000;
    for (let attempt = 0; attempt < 3 && Date.now() < deadline; attempt++) {
      const result = await discover({ mode, settings, seen, difficulty: level, style });
      if (result.status !== "ok") return response(result);
      const saved = await recordSeen(auth.ownerId, result.word);
      if (saved) {
        metric("discover", started, 200, 1);
        return response({ status: "ok", word: saved });
      }
      if (!skipDuplicates) {
        const previous = (await viewWord(auth.ownerId, result.word.id))?.collected;
        if (previous && previous.removedAt === null) return response({ status: "ok", word: previous });
      }
      seen.push(result.word.id);
    }
    return response({ status: "error" }, 503);
  } catch {
    metric("discover", started, 503);
    return response({ status: "error" }, 503);
  }
}
