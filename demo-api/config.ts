import type { Mode } from "./app.ts";

export function readSecret(): string {
  const secret = process.env.DEMO_JWT_SECRET;
  if (!secret) throw new Error("Set DEMO_JWT_SECRET");
  return secret;
}

export function readMode(): Mode {
  const mode = process.env.DEMO_MODE ?? "vulnerable";
  if (mode !== "vulnerable" && mode !== "fixed") {
    throw new Error('DEMO_MODE must be "vulnerable" or "fixed"');
  }
  return mode;
}
