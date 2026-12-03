import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { hashOwnerPassword } from "../src/lib/owner-password";

async function main() {
  if (!process.stdin.isTTY) throw new Error("Run this command from an interactive terminal.");
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const terminal = createInterface({ input: process.stdin, output: muted, terminal: true });
  async function readPassword(label: string) {
    process.stderr.write(label);
    try {
      return await terminal.question("");
    } finally {
      process.stderr.write("\n");
    }
  }

  try {
    const password = await readPassword("New owner password: ");
    const confirmation = await readPassword("Confirm owner password: ");
    if (password !== confirmation) throw new Error("Passwords do not match.");
    console.log("WORDME_OWNER_PASSWORD_HASH=" + await hashOwnerPassword(password));
  } finally {
    terminal.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Couldn’t hash the owner password.");
  process.exitCode = 1;
});
