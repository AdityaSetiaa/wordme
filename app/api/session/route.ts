import type { NextRequest } from "next/server";
import { authorize, login, logout, response } from "@/src/lib/session";

export function GET(request: NextRequest) {
  const auth = authorize(request);
  return "error" in auth ? auth.error : response({ local: auth.local });
}

export function POST(request: NextRequest) {
  return login(request);
}

export function DELETE(request: NextRequest) {
  return logout(request);
}
