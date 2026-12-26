import { isChord } from "./chords.ts";

// The stored song format: a small subset of ChordPro. Lyrics with chords inline,
// "[Am]word", and sections between {start_of_verse: Verse 1} and {end_of_verse}.

const NO_CHORD = /^n\.?c\.?$/i;
/** "N.C." marks a place where nothing is played. */
export const isNoChord = (chord: string) => NO_CHORD.test(chord);

export type Fragment = { chord: string | null; text: string };
export type Section = { label: string | null; lines: Fragment[][] };

const DIRECTIVE = /^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/i;
const START = /^(?:start_of_|so(?=[vcb]$))(\w+)$/;
const END = /^(?:end_of_|eo(?=[vcb]$))\w+$/;
const SHORT_NAMES: Record<string, string> = { v: "verse", c: "chorus", b: "bridge" };

function parseLine(line: string): Fragment[] {
  // The split keeps the chords: ["A", "G", "mazing ", "C", "grace"].
  const parts = line.split(/\[([^[\]]+)\]/);
  const fragments: Fragment[] = [];
  if (parts[0]) fragments.push({ chord: null, text: parts[0] });
  for (let i = 1; i < parts.length; i += 2) {
    fragments.push({ chord: parts[i], text: parts[i + 1] });
  }
  return fragments;
}

export function parseBody(body: string): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  let inside = false; // between a start_of and an end_of directive

  for (const line of body.split(/\r?\n/)) {
    const directive = DIRECTIVE.exec(line);
    if (directive) {
      const name = directive[1].toLowerCase();
      const start = START.exec(name);
      if (start) {
        const kind = SHORT_NAMES[start[1]] ?? start[1];
        current = { label: directive[2] || kind[0].toUpperCase() + kind.slice(1), lines: [] };
        sections.push(current);
        inside = true;
      } else if (END.test(name)) {
        current = null;
        inside = false;
      }
      continue;
    }
    if (!line.trim()) {
      if (inside) current?.lines.push([]);
      else current = null;
      continue;
    }
    if (!current) {
      current = { label: null, lines: [] };
      sections.push(current);
    }
    current.lines.push(parseLine(line));
  }
  return sections;
}

/** A fragment with its place in the song text: `at` is its "[", or the text when it has no chord. */
export type MappedFragment = Fragment & { at: number; textAt: number };
/** `end` is before the line break. */
export type MappedLine = { start: number; end: number; fragments: MappedFragment[] };
export type MappedSection = { label: string | null; lines: MappedLine[] };

/** parseLine() with places, counted from `start`. */
export function mapLine(line: string, start = 0): MappedFragment[] {
  const found = [...line.matchAll(/\[([^[\]]+)\]/g)];
  const fragments: MappedFragment[] = [];
  const lead = found[0]?.index ?? line.length;
  if (lead > 0) fragments.push({ chord: null, text: line.slice(0, lead), at: start, textAt: start });
  found.forEach(({ 0: { length }, 1: chord, index }, i) => {
    const textAt = index + length;
    fragments.push({ chord, text: line.slice(textAt, found[i + 1]?.index), at: start + index, textAt: start + textAt });
  });
  return fragments;
}

/** parseBody() with places, for the screen that puts chords into the text. The tests hold the two equal. */
export function mapBody(body: string): MappedSection[] {
  const sections: MappedSection[] = [];
  let current: MappedSection | null = null;
  let inside = false;

  for (const { 0: line, index: start } of body.matchAll(/(?<=^|\n)(?:(?!\r?\n)[^])*/g)) {
    const directive = DIRECTIVE.exec(line);
    if (directive) {
      const name = directive[1].toLowerCase();
      const kind = START.exec(name)?.[1];
      if (kind) {
        const [{ label }] = parseBody(line);
        current = { label, lines: [] };
        sections.push(current);
        inside = true;
      } else if (END.test(name)) {
        current = null;
        inside = false;
      }
      continue;
    }
    if (!line.trim() && !inside) {
      current = null;
      continue;
    }
    if (!current) {
      current = { label: null, lines: [] };
      sections.push(current);
    }
    current.lines.push({ start, end: start + line.length, fragments: line.trim() ? mapLine(line, start) : [] });
  }
  return sections;
}

/**
 * "[Am] Words" becomes "[Am]Words", so the words of a line start at the edge with the chord above
 * them. Chords played before the words, and a "(x4)" after a chord, keep their place.
 */
function trimStart(line: Fragment[]): Fragment[] {
  const [first, ...rest] = line;
  const text = first?.text.trimStart();
  if (!first || text === first.text || REPEAT.test(text.trim())) return line;
  if (text) return [{ ...first, text }, ...rest];
  return first.chord === null ? trimStart(rest) : line;
}

/**
 * Splits a line into words for the screen. A word never breaks across two rows, and a chord
 * in the middle of one stays on its syllable: [["A"], ["G", "mazing "]] is a single word.
 */
export function toWords(line: Fragment[]): Fragment[][] {
  const words: Fragment[][] = [];
  let word: Fragment[] = [];
  for (const { chord, text } of trimStart(line)) {
    const pieces = text.match(/\S*\s+|\S+$/g) ?? [""];
    pieces.forEach((piece, i) => {
      word.push({ chord: i === 0 ? chord : null, text: piece });
      if (/\s$/.test(piece)) {
        words.push(word);
        word = [];
      }
    });
  }
  if (word.length) words.push(word);
  return words;
}

export type SongFile = {
  title: string;
  artist: string | null;
  original_key: string;
  capo: number;
  time_signature: string | null;
  tempo_bpm: number | null;
  tags: string[];
  source_url: string | null;
  copyright_status: string;
  body: string;
};

const HEADER = new Set(
  "title artist key capo time tempo tags source_url copyright_status".split(" "),
);

export function parseChoFile(text: string): SongFile {
  const header: Record<string, string> = {};
  const rest: string[] = [];
  for (const line of text.normalize("NFC").split(/\r?\n/)) {
    const directive = DIRECTIVE.exec(line);
    let name = directive?.[1].toLowerCase() ?? "";
    let value = directive?.[2] ?? "";
    if (name === "meta") {
      const space = value.indexOf(" ");
      name = value.slice(0, space);
      value = value.slice(space + 1).trim();
    }
    if (HEADER.has(name)) header[name] = value;
    else rest.push(line);
  }
  return {
    title: header.title ?? "",
    artist: header.artist || null,
    original_key: header.key ?? "",
    capo: Number(header.capo ?? 0),
    time_signature: header.time || null,
    tempo_bpm: header.tempo ? Number(header.tempo) : null,
    tags: (header.tags ?? "").split(",").map((tag) => tag.trim()).filter(Boolean),
    source_url: header.source_url || null,
    copyright_status: header.copyright_status ?? "unknown",
    body: rest.join("\n").trim(),
  };
}

const SECTION_NAMES: [RegExp, string][] = [
  [/^(?:pre-?chorus|chorus|refrain|ρεφρ[εέ]ν)$/i, "chorus"],
  [/^(?:bridge|middle|γ[εέ]φυρα)$/i, "bridge"],
  [/^(?:verse|intro|outro|solo|interlude|instrumental|ending|κουπλ[εέ]|στροφ[ηή]|εισαγωγ[ηή])$/i, "verse"],
];

/** "Verse 1", "Chorus:" or "[Bridge]" gives the label and the kind of section. */
function sectionHeader(line: string): { label: string; kind: string } | null {
  const label = line.trim().replace(/^\[(.*)\]$/, "$1").replace(/:$/, "").trim();
  const name = label.replace(/\s*\d+$/, "");
  const kind = SECTION_NAMES.find(([pattern]) => pattern.test(name))?.[1];
  return kind ? { label, kind } : null;
}

/** "[Intro] G C D" gives the header and the chords, still in their columns. */
function labelledChords(line: string) {
  const match = /^(\s*(?:\[[^\]]+\]|[^:[\]]+:|\S+)\s+)(\S.*)$/.exec(line);
  const header = match && sectionHeader(match[1]);
  const rest = match && " ".repeat(match[1].length) + match[2];
  return header && rest && chordLine(rest) ? { header, rest } : null;
}

// The Greek capitals that look like chord roots, and the printed sharp and flat signs.
const LOOKALIKES: Record<string, string> = { Α: "A", Β: "B", Ε: "E", "♯": "#", "♭": "b" };
export const cleanChord = (text: string) =>
  text.replace(/[ΑΒΕ♯♭]/g, (sign) => LOOKALIKES[sign]).replace(/,$/, "");

// Written like a chord although isChord does not know it: "H7", "Am*", "Dx7".
const isNearChord = (text: string) => /^[A-H](?=\S*[\d#*])\S{1,7}$/.test(text);
const isAnyChord = (text: string) => isChord(text) || NO_CHORD.test(text);

const BAR_OR_BEAT = /^[|/\-–%.:]+$/;
const REPEAT = /^\(?(?:x\d+|\d+x)\)?$/i;

type Placed = { text: string; column: number };
type ChordLine = { chords: Placed[]; repeat: string };

/** The chords of a line with their columns, or null when the line is a lyric. */
function chordLine(line: string): ChordLine | null {
  const chords: Placed[] = [];
  let repeat = "";
  for (const { 0: token, index } of line.matchAll(/[^\s|]+/g)) {
    if (REPEAT.test(token)) repeat = ` (${token.replace(/[()]/g, "")})`;
    else if (!BAR_OR_BEAT.test(token)) chords.push({ text: cleanChord(token), column: index });
  }
  const known = chords.filter(({ text }) => isAnyChord(text)).length;
  const isChords =
    known * 2 > chords.length ||
    (chords.length > 0 && chords.every(({ text }) => isAnyChord(text) || isNearChord(text)));
  return isChords ? { chords, repeat } : null;
}

/** Whether a line is chords only, without brackets: "Am    G". */
export const isChordLine = (line: string) => chordLine(line) !== null;

function expandTabs(line: string): string {
  let out = "";
  for (const char of line) out += char === "\t" ? " ".repeat(8 - (out.length % 8)) : char;
  return out;
}

/** Square brackets mean a chord in the stored format, so other bracketed text gets round ones. */
function cleanLyric(line: string): string {
  return line.replace(/\[([^[\]]*)\]/g, (_, inner) => {
    const chord = cleanChord(inner);
    return isAnyChord(chord) || isNearChord(chord) ? `[${chord}]` : `(${inner})`;
  });
}

/** Every chord of a song in playing order, repeats included. "N.C." is not one. */
export function chordsOf(body: string): string[] {
  return parseBody(body)
    .flatMap((section) => section.lines.flat())
    .flatMap(({ chord }) => (chord !== null && !isNoChord(chord) ? [chord] : []));
}

/** The chords in a song that cannot be transposed, each once. */
export function unrecognisedChords(body: string): string[] {
  return [...new Set(chordsOf(body))].filter((chord) => !isChord(chord));
}

/** Turns pasted chords-above-lyrics text into the stored format. */
export function importChordsOverLyrics(text: string): string {
  const lines = text.normalize("NFC").split(/\r?\n/).map((line) => expandTabs(line).trimEnd());
  const out: string[] = [];
  let open: string | null = null;

  const close = () => {
    if (!open) return;
    while (out.at(-1) === "") out.pop();
    out.push(`{end_of_${open}}`, "");
    open = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const labelled = labelledChords(lines[i]);
    const line = labelled?.rest ?? lines[i];
    const header = labelled?.header ?? sectionHeader(line);
    if (header) {
      close();
      open = header.kind;
      out.push(`{start_of_${header.kind}: ${header.label}}`);
      if (!labelled) continue;
    }
    const found = chordLine(line);
    if (!found) {
      out.push(cleanLyric(line));
      continue;
    }
    const { chords, repeat } = found;
    const next = lines[i + 1] ?? "";
    if (!next || chordLine(next) || sectionHeader(next) || labelledChords(next) || DIRECTIVE.test(next)) {
      out.push(chords.map(({ text }) => `[${text}]`).join(" ") + repeat);
      continue;
    }
    // Right to left, so an insertion never moves the columns still to come.
    let lyric = next.replace(/\[/g, "(").replace(/\]/g, ")").padEnd(chords.at(-1)!.column);
    for (const { text, column } of chords.toReversed()) {
      lyric = `${lyric.slice(0, column)}[${text}]${lyric.slice(column)}`;
    }
    out.push(lyric + repeat);
    i++;
  }
  close();
  return out.join("\n").replace(/^\n+|\s+$/g, "");
}
