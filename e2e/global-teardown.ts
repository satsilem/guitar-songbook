import { readFileSync } from "node:fs";
import { GUARD_FILE } from "./env.ts";

/** Fails the run when the app's server asked the real LRCLIB, or when the guard against it was not there. */
export default function teardown() {
  const notes = readFileSync(GUARD_FILE, "utf8");
  if (!notes.includes("armed next start")) throw new Error("The guard against the real LRCLIB was not loaded: see e2e/no-lrclib.mjs");
  if (notes.includes("blocked")) throw new Error("A browser test asked the real LRCLIB. Only the stand-in may be asked.");
}
