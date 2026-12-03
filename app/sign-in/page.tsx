"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestJson } from "@/src/components/api";

export default function SignIn() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await requestJson("/api/session", "POST", { password: data.get("password") });
      router.replace("/");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t sign in.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="reading">
    <h1>Sign in</h1>
    <form onSubmit={submit}>
      <label className="standalone-field">Owner password<input name="password" type="password" autoComplete="current-password" required maxLength={512} /></label>
      <button className="button primary discover-button" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      {error && <p className="notice" role="alert">{error}</p>}
    </form>
  </div>;
}
