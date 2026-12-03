"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestJson } from "@/src/components/api";

export default function SignIn() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"idle" | "signing-in" | "opening">("idle");

  useEffect(() => {
    router.prefetch("/");
  }, [router]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "idle") return;
    const data = new FormData(event.currentTarget);
    setStatus("signing-in");
    setError("");
    try {
      await requestJson("/api/session", "POST", { password: data.get("password") });
      setStatus("opening");
      router.replace("/");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t sign in.");
      setStatus("idle");
    }
  }
  if (status === "opening") return <div className="reading">
    <h1>Today</h1>
    <p role="status">Opening your vocabulary…</p>
  </div>;

  return <div className="reading">
    <h1>Sign in</h1>
    <form onSubmit={submit}>
      <label className="standalone-field">Owner password<input name="password" type="password" autoComplete="current-password" required maxLength={512} disabled={status !== "idle"} /></label>
      <button className="button primary discover-button" disabled={status !== "idle"}>{status === "signing-in" ? "Signing in…" : "Sign in"}</button>
      {error && <p className="notice" role="alert">{error}</p>}
    </form>
  </div>;
}
