// LRCLIB, the open lyrics library: https://lrclib.net/docs. Asked only when the person taps Find lyrics.
// The words it finds go to the screen and nowhere else: never to a log, a cache or a table.
import { versionsOf, type LrclibRecord, type Version } from "./lyrics.ts";
import { searchWords } from "./song-rules.ts";

export type Lookup = { versions: Version[] } | { error: string };

/** LRCLIB asks every app for its name, version and address. */
export const USER_AGENT = "guitar-songbook/0.1 (https://github.com/satsilem/guitar-songbook)";
const SECONDS = 8; // the wait for one answer

/** LRCLIB, or a stand-in on this machine for the browser tests. */
export function lrclibBase(value = process.env.LRCLIB_URL): string {
  if (value === undefined) return "https://lrclib.net";
  if (!/^http:\/\/localhost:\d+$/.test(value)) throw new Error("LRCLIB_URL may only name http://localhost:<port>.");
  return value;
}

/** One search, by title and, when there is one, artist. */
export function askLrclib([title, artist]: string[], send: typeof fetch = fetch): Promise<Response> {
  const query = new URLSearchParams({ track_name: title, ...(artist && { artist_name: artist }) });
  return send(`${lrclibBase()}/api/search?${query}`, {
    headers: { "User-Agent": USER_AGENT },
    cache: "no-store",
    signal: AbortSignal.timeout(SECONDS * 1000),
  });
}

/** The results in an answer, with only the fields the app uses. Null when it is not a list. */
export function recordsIn(answer: unknown): LrclibRecord[] | null {
  if (!Array.isArray(answer)) return null;
  return answer.map((result) => {
    const { artistName, albumName, duration, instrumental, plainLyrics } = Object(result);
    return {
      artistName: String(artistName ?? ""),
      albumName: String(albumName ?? ""),
      duration: Number(duration) || 0,
      instrumental: instrumental === true,
      plainLyrics: typeof plainLyrics === "string" ? plainLyrics : null,
    };
  });
}

/** "30 seconds", from a Retry-After header: a number of seconds or a date. */
function pause(header: string | null): string {
  const seconds = Math.ceil(Number(header) || (Date.parse(header ?? "") - Date.now()) / 1000);
  if (!(seconds > 0)) return "a minute";
  return seconds === 1 ? "1 second" : `${seconds} seconds`;
}

async function search(words: string[], send: typeof fetch): Promise<{ records: LrclibRecord[] } | { error: string }> {
  try {
    const response = await askLrclib(words, send);
    if (response.status === 429) return { error: `LRCLIB is busy. Try again in ${pause(response.headers.get("Retry-After"))}.` };
    const records = response.ok ? recordsIn(await response.json().catch(rethrowTimeout)) : null;
    return records ? { records } : { error: "LRCLIB is not working right now. Try again later." };
  } catch (error) {
    if (isTimeout(error)) return { error: `LRCLIB did not answer in ${SECONDS} seconds. Try again.` };
    return { error: "LRCLIB could not be reached. Try again later." };
  }
}

const isTimeout = (error: unknown) => error instanceof Error && error.name === "TimeoutError";
/** An answer that is not JSON counts as no list; one cut off by the time limit is still a timeout. */
function rethrowTimeout(error: unknown): null {
  if (isTimeout(error)) throw error;
  return null;
}

/** The lyrics LRCLIB has for a song, or a message for the person. */
export async function findLyrics(title: string, artist: string, send: typeof fetch = fetch): Promise<Lookup> {
  if (!title.trim()) return { error: "Give the song a title first." };
  lrclibBase(); // a wrong address is a mistake in the settings, not a lost connection

  const words = searchWords(title, artist);
  for (const query of words.length > 1 ? [words, words.slice(0, 1)] : [words]) {
    const answer = await search(query, send);
    if ("error" in answer) return answer;
    const versions = versionsOf(answer.records, artist);
    if (versions.length) return { versions };
    if (answer.records.some(({ instrumental }) => instrumental)) return { error: "LRCLIB has this song only as instrumental, without words." };
  }
  return { error: "No lyrics found." };
}

/** What an answer looks like, in counts and field names only. For scripts/lrclib-check.mts. */
export function summary(status: number, answer: unknown): string {
  const records = recordsIn(answer);
  if (!records) return `status ${status}, not a list`;
  const fields = [...new Set((answer as unknown[]).flatMap((result) => Object.keys(Object(result))))].sort();
  const count = (is: (record: LrclibRecord) => boolean) => records.filter(is).length;
  return [
    `status ${status}, ${records.length} results: ${count(({ plainLyrics }) => !!plainLyrics)} with text, ${count(({ instrumental }) => instrumental)} instrumental, ${versionsOf(records, "").length} different`,
    `fields: ${fields.join(", ")}`,
  ].join("\n");
}
