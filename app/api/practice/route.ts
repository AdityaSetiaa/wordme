import { budget } from "@/src/lib/operational";
import type { NextRequest } from "next/server";
import { uuid } from "@/src/features/research/contracts";
import { validMode } from "@/src/features/practice/contracts";
import { PracticeProblem, getSession, gradeSession, practiceOverview, practiceStats, startSession } from "@/src/features/practice/service";
import { authorize, mutationAllowed, readPayload, response } from "@/src/lib/session";

const failure = (error: unknown) => error instanceof PracticeProblem ? response({ message: error.message }, error.status)
  : response({ message: "Couldn’t complete the practice request." }, 503);

export async function GET(request: NextRequest) {
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const params = request.nextUrl.searchParams;
  const session = params.get("session");
  if (session && !uuid(session)) return response({ message: "Invalid practice session." }, 400);
  try {
    return response(session ? await getSession(auth.ownerId, session)
      : params.has("stats") ? await practiceStats(auth.ownerId) : await practiceOverview(auth.ownerId));
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const limited = budget("practice");
  if (limited) return limited;
  const { mode } = await readPayload(request) ?? {};
  if (!validMode(mode)) return response({ message: "Choose an available practice mode." }, 400);
  try { return response(await startSession(auth.ownerId, mode)); } catch (error) { return failure(error); }
}

export async function PATCH(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const limited = budget("practice");
  if (limited) return limited;
  const { sessionId, questionId, answer } = await readPayload(request) ?? {};
  if (!uuid(sessionId) || !uuid(questionId) || typeof answer !== "string" || !answer.trim() || answer.length > 100) {
    return response({ message: "Enter a valid answer." }, 400);
  }
  try { return response(await gradeSession(auth.ownerId, sessionId, questionId, answer.trim())); } catch (error) { return failure(error); }
}
