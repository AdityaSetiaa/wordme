import type { NextRequest } from "next/server";
import { isDiscoveryCategory } from "@/src/features/vocabulary/catalog";
import { isWordId, libraryFilters, librarySorts, type LibraryFilter, type LibrarySort } from "@/src/features/vocabulary/account-types";
import { library, mutateWord, viewWord } from "@/src/features/vocabulary/repository";
import { authorize, mutationAllowed, readPayload, response } from "@/src/lib/session";

export async function GET(request: NextRequest) {
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const params = request.nextUrl.searchParams;
  const id = params.get("id");
  try {
    if (id !== null) {
      const word = isWordId(id) && await viewWord(auth.ownerId, id);
      return word ? response(word) : response({ message: "Word unavailable." }, 404);
    }
    const category = params.get("category");
    const filter = params.get("filter") as LibraryFilter;
    const sort = params.get("sort") as LibrarySort;
    return response(await library(auth.ownerId, {
      q: (params.get("q") ?? "").slice(0, 100).trim(),
      category: isDiscoveryCategory(category) ? category : undefined,
      filter: libraryFilters.includes(filter) ? filter : "all",
      sort: librarySorts.includes(sort) ? sort : "newest",
      page: Math.min(2000, Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1)),
    }));
  } catch {
    return response({ message: "Couldn’t load your vocabulary." }, 503);
  }
}

export async function PATCH(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const auth = authorize(request);
  if ("error" in auth) return auth.error;
  const body = await readPayload(request);
  const { id, operation, value } = body ?? {};
  if (!isWordId(id) || typeof operation !== "string" ||
      !["save", "favorite", "learned", "view", "remove", "restore", "forget"].includes(operation) ||
      ((operation === "favorite" || operation === "learned") && typeof value !== "boolean") ||
      (operation === "forget" && body?.confirmation !== true)) {
    return response({ message: "Invalid word action." }, 400);
  }
  try {
    return await mutateWord(auth.ownerId, id, operation, value === true)
      ? response({ ok: true })
      : response({ message: "The word isn’t available for this action." }, 404);
  } catch {
    return response({ message: "Couldn’t update the word." }, 503);
  }
}
