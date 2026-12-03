import { budget } from "@/src/lib/operational";
import type { NextRequest } from "next/server";
import { isWordId } from "@/src/features/vocabulary/account-types";
import { parseEnrichment, researchOptions } from "@/src/features/research/service";
import { storeEnrichment, viewWord } from "@/src/features/vocabulary/repository";
import { authorize, mutationAllowed, readPayload, response } from "@/src/lib/session";

const active = new Set<string>();
export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const limited = budget("enrich");
  if (limited) return limited;
  const { id, refresh } = await readPayload(request) ?? {};
  if (!isWordId(id) || (refresh !== undefined && typeof refresh !== "boolean")) return response({ message: "Invalid word." }, 400);
  if (active.has(auth.ownerId)) return response({ message: "An explanation is already being generated." }, 409);
  active.add(auth.ownerId);
  try {
    const view = await viewWord(auth.ownerId, id);
    if (!view || view.collected?.removedAt != null) return response({ message: "Word unavailable." }, 404);
    const { word } = view;
    if (word.enrichment && !refresh) return response({ enrichment: word.enrichment });
    const config = researchOptions("/v1/enrich");
    if (!config) return response({ message: "AI explanations are unavailable." }, 503);
    const result = await fetch(config.url, {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.key },
      body: JSON.stringify({ word: {
        id: word.id, word: word.id, senseId: word.senseId, definition: word.definition,
        example: word.example, partOfSpeech: word.partOfSpeech, source: word.source,
        discoveryCategories: word.discoveryCategories, synonyms: word.synonyms, antonyms: word.antonyms,
      }, refresh: refresh === true }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!result.ok) return response({ message: "AI explanations are unavailable." }, 503);
    const { enrichment: raw, aiStatus } = await result.json();
    const enrichment = parseEnrichment(raw, word);
    if (!enrichment) return response({ message: aiStatus === "quota" ? "The AI provider is rate limited. Try again later." :
      "AI explanations are unavailable for this sense." }, 503);
    if (!await storeEnrichment(word, enrichment)) return response({ message: "The word changed. Reopen it and try again." }, 409);
    return response({ enrichment });
  } catch {
    return response({ message: "Couldn’t generate an explanation." }, 503);
  } finally {
    active.delete(auth.ownerId);
  }
}
