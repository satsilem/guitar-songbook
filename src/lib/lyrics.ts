// Lyrics found on the web, on their way into the song text. Pure: src/lib/lrclib.ts does the asking.
import { isChordLine } from "./chordpro.ts";

/** One search result, with LRCLIB's own field names. */
export type LrclibRecord = {
  artistName: string;
  albumName: string;
  /** In seconds. */
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
};

export type Version = {
  artist: string;
  album: string;
  seconds: number;
  /** Lines with words. */
  lines: number;
  /** How many results have this text, or nearly. */
  found: number;
  text: string;
};

const MOST = 5; // versions shown
const SAME = 0.9; // the part of the shorter text's lines that the longer one has

/** Without case, accents and punctuation, so "Ήταν, λέει" and "ΗΤΑΝ ΛΕΕΙ" are the same. */
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ς/g, "σ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const LINE_END = /\r\n|\r|\n/;
const plainLines = (text: string) => text.split(LINE_END).map(plain).filter(Boolean);

/** The different texts among the results: near copies count as one, the asked artist's come first. */
export function versionsOf(records: LrclibRecord[], artist: string): Version[] {
  const asked = plain(artist);
  const texts = records
    .filter(({ instrumental }) => !instrumental)
    .map((record) => ({ record, text: record.plainLyrics ?? "", lines: plainLines(record.plainLyrics ?? ""), his: asked !== "" && plain(record.artistName) === asked }))
    .filter(({ lines }) => lines.length > 0)
    .sort((a, b) => b.lines.length - a.lines.length); // the longest text of a version starts it

  const groups: { has: Set<string>; members: typeof texts }[] = [];
  for (const one of texts) {
    const group = groups.find(({ has }) => one.lines.filter((line) => has.has(line)).length >= SAME * one.lines.length);
    if (group) group.members.push(one);
    else groups.push({ has: new Set(one.lines), members: [one] });
  }

  return groups
    .map(({ members }) => ({ members, shown: members.find(({ his }) => his) ?? members[0] }))
    .sort((a, b) => Number(b.shown.his) - Number(a.shown.his) || b.members.length - a.members.length)
    .slice(0, MOST)
    .map(({ members, shown: { record, text, lines } }) => ({
      artist: record.artistName,
      album: record.albumName,
      seconds: record.duration,
      lines: lines.length,
      found: members.length,
      text,
    }));
}

const LONGEST = 20_000; // characters

/** Found text as plain words. Square brackets would be read as chords and a line in curly ones as a command, so both become round. */
export function cleanLyrics(text: string): string {
  const cleaned = text
    .normalize("NFC")
    .split(LINE_END)
    .map((line) => line.trimEnd().replace(/\[/g, "(").replace(/\]/g, ")").replace(/^\s*\{(.*)\}$/, "($1)"))
    .join("\n")
    .trim();
  if (cleaned.length <= LONGEST) return cleaned;
  const end = cleaned.lastIndexOf("\n", LONGEST);
  return cleaned.slice(0, end > 0 ? end : LONGEST).trimEnd();
}

const START = /^\s*\{\s*start_of_verse\s*:\s*lyrics\s*\}\s*$/i;
const ANY_START_OR_END = /^\s*\{\s*(?:(?:start|end)_of_\w+|[se]o[vcb])\s*(?::.*)?\}\s*$/i;
const END = /^\s*\{\s*end_of_verse\s*\}\s*$/i;

const mayHoldChord = (line: string) => /[[\]]/.test(line) || isChordLine(line);

/** The first and last line of the last Lyrics section without a chord, in brackets or not. */
function chordless(lines: string[]): [number, number] | null {
  for (let start = lines.length - 1; start >= 0; start--) {
    if (!START.test(lines[start])) continue;
    const end = lines.findIndex((line, i) => i > start && ANY_START_OR_END.test(line));
    if (end > 0 && END.test(lines[end]) && !lines.slice(start + 1, end).some(mayHoldChord)) return [start, end];
  }
  return null;
}

/**
 * The song text with these lyrics in a section "Lyrics": in place of one that holds no chord, or else last.
 * No chord is ever removed or moved.
 */
export function addLyrics(body: string, lyrics: string): string {
  const section = `{start_of_verse: Lyrics}\n${cleanLyrics(lyrics)}\n{end_of_verse}`;
  const lines = body.split("\n");
  const old = chordless(lines);
  if (old) return [...lines.slice(0, old[0]), section, ...lines.slice(old[1] + 1)].join("\n");
  return body.trim() ? `${body.trimEnd()}\n\n${section}` : section;
}
