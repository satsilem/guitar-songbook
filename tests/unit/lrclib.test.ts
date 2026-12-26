import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { findLyrics, lrclibBase, summary, USER_AGENT, type Lookup } from "../../src/lib/lrclib.ts";

// Nothing here goes out: every test passes its own `send`. The lines are made up.
const record = (over = {}) => ({
  id: 1, name: "The Kettle", trackName: "The Kettle", artistName: "The Spoons", albumName: "Kitchen", duration: 185,
  instrumental: false, plainLyrics: "The kettle sings\nA spoon forgets", syncedLyrics: null, ...over,
});
type Call = { url: URL; init: RequestInit };

/** A stand-in for fetch that gives these answers one after the other. */
function sender(...answers: (unknown | Response | Error)[]) {
  const calls: Call[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url: new URL(url), init });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer instanceof Response ? answer : Response.json(answer);
  }) as typeof fetch;
  return { send, calls };
}
const errorOf = (lookup: Lookup) => ("error" in lookup ? lookup.error : "no error");

/** Fails the test when anything is logged: a log would hold lyrics. */
function silent(t: TestContext) {
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((name) => t.mock.method(console, name, () => {}));
  return () => assert.deepEqual(spies.map((spy) => spy.mock.callCount()), [0, 0, 0, 0, 0]);
}

test("one request, with the title, the artist and the name of the app, and nothing else", async (t) => {
  const quiet = silent(t);
  const { send, calls } = sender([record(), record({ artistName: "Forks", instrumental: true })]);
  const lookup = await findLyrics(" Yours & Mine ", "Μάρκος", send);
  assert.ok("versions" in lookup);
  assert.deepEqual(lookup.versions, [{ artist: "The Spoons", album: "Kitchen", seconds: 185, lines: 2, found: 1, text: "The kettle sings\nA spoon forgets" }]);
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url.origin + url.pathname, "https://lrclib.net/api/search");
  assert.deepEqual([...url.searchParams], [["track_name", "Yours & Mine"], ["artist_name", "Μάρκος"]]);
  assert.equal(USER_AGENT, "guitar-songbook/0.1 (https://github.com/satsilem/guitar-songbook)");
  assert.deepEqual([...new Headers(init.headers)], [["user-agent", USER_AGENT]]);
  assert.equal(init.cache, "no-store");
  assert.ok(init.signal);
  quiet();
});

test("nothing found is tried once more with the title alone", async () => {
  const found = sender([], [record()]);
  assert.ok("versions" in (await findLyrics("One", "Somebody", found.send)));
  assert.deepEqual(found.calls.map(({ url }) => [...url.searchParams.keys()]), [["track_name", "artist_name"], ["track_name"]]);

  const nothing = sender([], [record({ plainLyrics: null })]);
  assert.equal(errorOf(await findLyrics("One", "Somebody", nothing.send)), "No lyrics found.");
  for (const artist of ["Traditional", ""]) {
    const once = sender([]);
    assert.equal(errorOf(await findLyrics("One", artist, once.send)), "No lyrics found.");
    assert.deepEqual(once.calls.map(({ url }) => [...url.searchParams.keys()]), [["track_name"]]);
  }
});

test("a song that is only instrumental says so, without a second request", async () => {
  const { send, calls } = sender([record({ instrumental: true, plainLyrics: null })]);
  assert.match(errorOf(await findLyrics("One", "Somebody", send)), /instrumental/);
  assert.equal(calls.length, 1);
});

test("no title, nothing sent", async () => {
  const { send, calls } = sender();
  assert.match(errorOf(await findLyrics("  ", "Somebody", send)), /title/);
  assert.equal(calls.length, 0);
});

test("each thing that goes wrong has its own message, and no request is repeated", async (t) => {
  const quiet = silent(t);
  const busy = (after?: string) => new Response("", { status: 429, headers: after ? { "Retry-After": after } : {} });
  const cases: [unknown, RegExp][] = [
    [busy("30"), /in 30 seconds\./], [busy("1"), /in 1 second\./], [busy(), /in a minute\./],
    [busy(new Date(Date.now() + 90_000).toUTCString()), /in (?:89|90) seconds\./], [busy("soon"), /in a minute\./],
    [new DOMException("late", "TimeoutError"), /8 seconds/],
    [new TypeError("fetch failed"), /could not be reached/],
    [new Response("", { status: 500 }), /not working/],
    [new Response("<html>"), /not working/], [{ message: "x" }, /not working/], [[null, 3, {}], /No lyrics found/],
  ];
  for (const [answer, message] of cases) {
    const { send, calls } = sender(answer);
    assert.match(errorOf(await findLyrics("One", "", send)), message);
    assert.equal(calls.length, 1);
  }
  quiet();
});

test("only a stand-in on this machine can take LRCLIB's place", async () => {
  assert.equal(lrclibBase(undefined), "https://lrclib.net");
  assert.equal(lrclibBase("http://localhost:3340"), "http://localhost:3340");
  for (const value of ["https://example.test", "http://localhost.example.test", "http://localhost:3340@example.test", "http://localhost:3340/x", "http://localhost", ""])
    assert.throws(() => lrclibBase(value), /LRCLIB_URL/, value);

  const { send, calls } = sender([record()]);
  process.env.LRCLIB_URL = "https://example.test";
  try {
    await assert.rejects(findLyrics("One", "", send), /LRCLIB_URL/);
  } finally {
    delete process.env.LRCLIB_URL;
  }
  assert.equal(calls.length, 0);
});

test("the guard of the browser tests stops a server that asks the real LRCLIB", () => {
  const file = join(mkdtempSync(join(tmpdir(), "guard-")), "guard.txt");
  // As the app's server gets it. Nothing goes out: the guard throws before the request, and .test is no real domain.
  const run = (url: string) =>
    execFileSync(process.execPath, ["-e", `fetch(${url}).then(() => console.log("sent"), (e) => console.log(e.message))`], {
      env: { ...process.env, NODE_OPTIONS: "--import ./e2e/no-lrclib.mjs", LRCLIB_GUARD_FILE: file },
      encoding: "utf8",
    });
  assert.match(run('"https://not-lrclib.test/"'), /fetch failed/);
  assert.equal(readFileSync(file, "utf8"), "armed\n");
  for (const url of ['"https://lrclib.net/api/search"', 'new URL("https://www.lrclib.net/")', 'new Request("http://LRCLIB.net")']) {
    assert.match(run(url), /blocked/);
  }
  assert.equal(readFileSync(file, "utf8"), "armed\n" + "armed\nblocked\n".repeat(3));
});

test("the report of the real check holds counts and field names, never words", () => {
  const report = summary(200, [record(), record(), record({ instrumental: true, plainLyrics: null })]);
  assert.match(report, /status 200, 3 results: 2 with text, 1 instrumental, 1 different/);
  assert.match(report, /plainLyrics/);
  for (const word of ["kettle", "Kettle", "spoon", "Spoons", "Kitchen"]) assert.ok(!report.includes(word), word);
  assert.equal(summary(500, { message: "The kettle" }), "status 500, not a list");
});
