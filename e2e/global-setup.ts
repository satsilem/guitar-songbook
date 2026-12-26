import { randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { request } from "@playwright/test";
import { script, sql } from "./db.ts";
import { EMAIL, ORIGIN, PIN_FILE, STATE } from "./env.ts";

export default async function setup() {
  script("migrate.mjs");
  await sql('TRUNCATE songs, lists, "user", "rateLimit", sign_in_tries CASCADE'); // the e2e database only
  script("seed.mts");
  // Never one that set-pin refuses, like 485485, nor with auth.spec's 73 in front.
  const pin = `480${randomInt(100, 480)}`;
  script("set-pin.mts", `${EMAIL}\n${pin}\n${pin}\n`);
  mkdirSync(".tmp", { recursive: true });
  writeFileSync(PIN_FILE, pin);

  const api = await request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } });
  const response = await api.post("/api/auth/sign-in/email", { data: { email: EMAIL, password: pin } });
  if (!response.ok()) throw new Error(`e2e sign-in failed: ${response.status()}`);
  await api.storageState({ path: STATE });
  await api.dispose();
}
