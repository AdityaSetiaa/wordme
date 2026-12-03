import { budget, metric } from "@/src/lib/operational";
import type { NextRequest } from "next/server";
import { isWordId } from "@/src/features/vocabulary/account-types";
import { uuid } from "@/src/features/research/contracts";
import { ResearchProblem, getRun, parseResearch, researchWord, runResearch, saveResearch } from "@/src/features/research/service";
import { authorize, mutationAllowed, readPayload, response } from "@/src/lib/session";

const failure = (error: unknown) => error instanceof ResearchProblem ? response({ message: error.message }, error.status)
  : response({ message: "Couldn’t complete the research request." }, 503);

export async function GET(request: NextRequest) {
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const params = request.nextUrl.searchParams;
  const id = params.get("id");
  const runId = params.get("runId");
  if (!uuid(runId) || (id !== null && !isWordId(id))) return response({ message: "Invalid research ID." }, 400);
  try {
    const result = id ? await researchWord(auth.ownerId, runId, id) : await getRun(auth.ownerId, runId);
    return result ? response(result) : response({ message: id ? "Word unavailable." : "Research run unavailable." }, 404);
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const limited = budget("research");
  if (limited) return limited;
  const input = parseResearch(await readPayload(request) ?? {});
  if (!input) return response({ message: "Enter a prompt and choose valid sources and filters." }, 400);
  const started = Date.now();
  try {
    const run = await runResearch(auth.ownerId, input);
    metric("research", started, run.status === "failed" ? 503 : 200, run.words.length);
    return response(run);
  } catch (error) {
    const result = failure(error);
    metric("research", started, result.status);
    return result;
  }
}

export async function PATCH(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const { runId, ids } = await readPayload(request) ?? {};
  if (!uuid(runId) || (ids !== undefined && (!Array.isArray(ids) || ids.length > 15 || !ids.every(isWordId)))) {
    return response({ message: "Invalid research selection." }, 400);
  }
  try { return response(await saveResearch(auth.ownerId, runId, ids)); } catch (error) { return failure(error); }
}
