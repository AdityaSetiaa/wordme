import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

if ((process.env.RESEARCH_API_SECRET?.length ?? 0) < 32) {
  process.stderr.write("Set RESEARCH_API_SECRET in .env.local before starting the local research service.\n");
  process.exitCode = 1;
} else {
  const child = spawn("research/.venv/bin/python", [
    "-m", "uvicorn", "research.app.main:app", "--host", "127.0.0.1", "--port", "8000",
  ], { stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => child.kill(signal));
  child.once("error", () => {
    process.stderr.write("Couldn’t start Python. Install the research virtual environment first.\n");
    process.exitCode = 1;
  });
  child.once("exit", (code) => { process.exitCode = code ?? 1; });
}
