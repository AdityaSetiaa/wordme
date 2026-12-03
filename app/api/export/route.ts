import { budget, metric } from "@/src/lib/operational";
import type { NextRequest } from "next/server";
import { authorize, mutationAllowed, readPayload, response } from "@/src/lib/session";
import { uuid } from "@/src/features/research/contracts";
import { runExport } from "@/src/features/export/service";
import { sheetsConfig } from "@/src/features/export/sheets";

export function GET(request: NextRequest) {
  const auth = authorize(request);
  return "error" in auth ? auth.error : response({ enabled: !!sheetsConfig() });
}

export async function POST(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const limited = budget("export");
  if (limited) return limited;
  if (!sheetsConfig()) return response({ message: "Google Sheets export is unavailable." }, 503);
  const { requestId, kind, runId } = await readPayload(request) ?? {};
  if (!uuid(requestId) || (kind !== "library" && kind !== "research") || (kind === "research" && !uuid(runId))) {
    return response({ message: "Invalid export request." }, 400);
  }
  const started = Date.now();
  try {
    const result = await runExport(auth.ownerId, requestId, kind === "library" ? { kind } : { kind, runId: String(runId) });
    metric("export", started, result.status === "failed" ? 503 : 200, result.completedBatches);
    return response(result);
  } catch {
    return response({ message: "Couldn’t complete the export. Your vocabulary is still saved." }, 503);
  }
}
