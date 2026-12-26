// Loaded into the app's server by the browser tests (NODE_OPTIONS in env.ts): a request to the
// real LRCLIB is refused and written down, and global-teardown.ts then fails the run.
import { appendFileSync } from "node:fs";
import { basename } from "node:path";

const note = (word) => appendFileSync(process.env.LRCLIB_GUARD_FILE, `${word}\n`);
const real = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const { host, hostname } = new URL(input instanceof Request ? input.url : input);
  if (/(^|\.)lrclib\.net$/.test(hostname)) {
    note("blocked");
    throw new Error("blocked: a browser test asked the real LRCLIB");
  }
  if (process.env.LRCLIB_URL?.endsWith(`//${host}`)) note("watched"); // the stand-in: proves the guard sits in the app's server
  return real(input, init);
};
const [, script = "", command = ""] = process.argv;
note(`armed ${basename(script)} ${command}`.trim()); // "armed next start" in the app's server
