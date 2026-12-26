import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Slot 0 is a normal run. scripts/e2e-parallel.sh gives each group of tests its own slot:
// its own port, database and sign-in, so the groups can run side by side.
const SLOT = Number(process.env.E2E_SLOT ?? 0);
export const PORT = 3310 + SLOT;
export const ORIGIN = `http://localhost:${PORT}`;
export const STATE = `.tmp/e2e-state-${SLOT}.json`;
export const EMAIL = "e2e@example.test";
export const PIN_FILE = `.tmp/e2e-pin-${SLOT}.txt`;
/** A stand-in for lrclib.net: e2e/lrclib-stub.mjs. */
export const LRCLIB_PORT = 3340 + SLOT;
export const LRCLIB = `http://localhost:${LRCLIB_PORT}`;
export const GUARD_FILE = `.tmp/e2e-guard-${SLOT}.txt`;
const DATABASE_URL = `postgres://gsa:gsa@127.0.0.1:55532/gsa_test${SLOT ? `_${SLOT}` : ""}`;

export const E2E_ENV = {
  DATABASE_URL,
  BETTER_AUTH_URL: ORIGIN,
  BETTER_AUTH_SECRET: "e2e-only-secret-that-protects-a-throwaway-database",
  TRUSTED_ORIGINS: "",
  NEXT_DIST_DIR: ".next-e2e",
  LRCLIB_URL: LRCLIB,
  LRCLIB_GUARD_FILE: resolve(GUARD_FILE),
  NODE_OPTIONS: `--import ${pathToFileURL(resolve("e2e/no-lrclib.mjs"))}`,
};
