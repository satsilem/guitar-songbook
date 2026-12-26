import { defineConfig } from "@playwright/test";
import { E2E_ENV, GUARD_FILE, LRCLIB, LRCLIB_PORT, ORIGIN, PORT, STATE } from "./e2e/env.ts";

// Builds and starts its own server on port 3310 with its own database, gsa_test,
// so a run never touches the songs in the normal one.
export default defineConfig({
  testDir: "e2e",
  outputDir: `test-results/${PORT}`,
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  workers: 1, // every spec shares the one database
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: { baseURL: ORIGIN, storageState: STATE, hasTouch: true },
  projects: [
    { name: "phone", testIgnore: /auth|-proof/, use: { viewport: { width: 390, height: 844 }, isMobile: true } },
    { name: "tablet", testIgnore: /auth|seed|print|-proof/, use: { viewport: { width: 820, height: 1180 }, isMobile: true } },
    // Two columns are on by default from 1024 px.
    { name: "wide", testMatch: /room|-proof|lists|print|progressions|circle|place/, use: { viewport: { width: 1180, height: 820 }, isMobile: true } },
    // Safari's engine. Needs: npx playwright install --with-deps webkit
    ...(process.env.PW_WEBKIT
      ? [{ name: "webkit", testMatch: /pages-proof/, use: { browserName: "webkit" as const, viewport: { width: 1180, height: 820 } } }]
      : []),
    // Last: these tests sign out, change the password and use up the sign-in limit.
    { name: "auth", testMatch: /auth/, dependencies: ["phone", "tablet", "wide"] },
  ],
  webServer: [
    { command: `node e2e/lrclib-stub.mjs ${LRCLIB_PORT}`, url: `${LRCLIB}/seen` },
    {
      // The guard's file is emptied here: the global setup runs after the server has started.
      command: `mkdir -p .tmp && : > ${GUARD_FILE} && ${process.env.E2E_BUILT ? "" : "npx next build && "}npx next start -p ${PORT}`,
      url: `${ORIGIN}/sign-in`,
      timeout: 120_000,
      env: E2E_ENV,
      stdout: "pipe",
    },
  ],
});
