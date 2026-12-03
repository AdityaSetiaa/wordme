import { datasetLinks, vocabularyDefaults } from "@/src/lib/environment";
import type { NextRequest } from "next/server";
import { account, clearHistory, getSettings, setDailyGoal, setPreference } from "@/src/features/vocabulary/repository";
import { isDiscoveryCategory, isDifficulty, isStyle } from "@/src/features/vocabulary/catalog";
import { authorize, mutationAllowed, readPayload, response } from "@/src/lib/session";

export async function GET(request: NextRequest) {
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  try {
    const { sources, wordsPerRun, difficulty } = vocabularyDefaults();
    return response({ ...await account(auth.ownerId), local: auth.local, defaults: { sources, wordsPerRun, difficulty, datasetLinks: datasetLinks() } });
  } catch {
    return response({ message: "Couldn’t load your vocabulary. Check the database connection and try again." }, 503);
  }
}

export async function PATCH(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const body = await readPayload(request);
  const { key, value, enabled } = body ?? {};
  if (key === "dailyGoal") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 50) {
      return response({ message: "Enter a goal between 1 and 50 words." }, 400);
    }
    try {
      await setDailyGoal(auth.ownerId, value);
      return response({ goal: value });
    } catch {
      return response({ message: "Couldn’t save the daily goal." }, 503);
    }
  }
  if (typeof enabled !== "boolean" ||
    !(key === "enabled" && isDiscoveryCategory(value) ||
      key === "difficulties" && isDifficulty(value) ||
      key === "styles" && isStyle(value))) {
    return response({ message: "Invalid discovery preferences." }, 400);
  }
  try {
    await setPreference(auth.ownerId, key, String(value), enabled);
    return response({ settings: await getSettings(auth.ownerId) });
  } catch {
    return response({ message: "Couldn’t save your preferences." }, 503);
  }
}

export async function DELETE(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const body = await readPayload(request);
  if (body?.confirmation !== "CLEAR" || typeof body.resetSettings !== "boolean") {
    return response({ message: "Confirm the reset by entering CLEAR." }, 400);
  }
  try {
    await clearHistory(auth.ownerId, body.resetSettings);
    return response({ ok: true });
  } catch {
    return response({ message: "Couldn’t clear vocabulary history." }, 503);
  }
}
