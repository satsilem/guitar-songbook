// Chord progressions to learn, as numerals: the chords are worked out for the key that is chosen, so
// the two cannot disagree.
import { chordNotes, playLabel, STANDARD_TUNING, transposeChord, transposeKey } from "./chords.ts";
import { shapeCost } from "./shapes.ts";
import { easiestCapo } from "./simplify.ts";

export type Progression = {
  id: string;
  style: string;
  name: string;
  /** In a minor key. The numerals count on the major scale of the home note all the same: i bVII bVI V. */
  minor: boolean;
  /** One numeral a bar: capital is major, small is minor. */
  bars: string[];
  /** The same bars with seventh chords. "7" on a capital is a dominant seventh, on a small one a minor seventh. */
  sevenths: string[] | null;
  seventhsFirst: boolean;
  heard: string;
};

function row(id: string, style: string, name: string, bars: string, sevenths: string | null, heard: string, seventhsFirst = false): Progression {
  return { id, style, name, minor: bars.startsWith("i "), bars: bars.split(" "), sevenths: sevenths?.split(" ") ?? null, seventhsFirst, heard };
}

export const PROGRESSIONS: Progression[] = [
  row("three-chords", "Folk and country", "Three chords", "I IV I V", "I IV I V7", "The three main chords of a key, in folk and country songs"),
  row("rock-and-roll", "Folk and country", "Rock and roll loop", "I IV V IV", null, "Early rock and roll loops"),
  row("four-chords", "Pop and rock", "Four chords", "I V vi IV", null, "Pop choruses, pop-punk"),
  row("four-chords-minor-start", "Pop and rock", "Four chords from the minor one", "vi IV I V", null, "The same four chords from the minor one, a sadder feel"),
  row("fifties", "Pop and rock", "Fifties", "I vi IV V", null, "1950s and early 1960s pop, doo-wop"),
  row("flat-seven", "Pop and rock", "Flat seven", "I bVII IV I", null, "Rock, folk and blues tunes with a lowered seventh chord"),
  row("canon", "Pop and rock", "Canon", "I V vi iii IV I IV V", null, "Pachelbel's Canon, reused in pop songs"),
  row("royal-road", "Pop and rock", "Royal road", "IV V iii vi", "IVmaj7 V7 iii7 vi", "Japanese pop"),
  row("blues-12", "Blues", "12 bar blues", "I I I I IV IV I I V IV I I", "I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 I7", "Blues, rock and roll", true),
  row("blues-12-quick", "Blues", "12 bar blues, quick change", "I IV I I IV IV I I V IV I V", "I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7", "Blues with an early IV and a V at the end that leads back", true),
  row("blues-12-minor", "Blues", "12 bar minor blues", "i i i i iv iv i i bVI V i i", "i7 i7 i7 i7 iv7 iv7 i7 i7 bVI7 V7 i7 i7", "Minor blues, jazz blues", true),
  row("two-five-one", "Jazz", "Two five one", "ii V I I", "ii7 V7 Imaj7 Imaj7", "Jazz standards; endings in pop and country", true),
  row("turnaround", "Jazz", "Turnaround", "I vi ii V", "Imaj7 vi7 ii7 V7", "Jazz and 1950s pop, leading back to the start", true),
  row("circle-four", "Jazz", "Round the circle", "vi ii V I", "vi7 ii7 V7 Imaj7", "Jazz standards and classical music, each chord a step round the circle of fifths"),
  row("ragtime", "Jazz", "Ragtime", "VI7 II7 V7 I", null, "Ragtime, American folk, jazz bridges"),
  row("minor-three", "Minor keys", "Three minor-key chords", "i iv V i", "i iv V7 i", "The three main chords of a minor key"),
  row("andalusian", "Minor keys", "Andalusian", "i bVII bVI V", "i bVII bVI V7", "Flamenco; rock and pop"),
  row("minor-rock", "Minor keys", "Minor rock", "i bVII bVI bVII", null, "Rock songs in a minor key"),
];

/** The twelve keys, from C up, by the names the songs use. */
export const keysFor = (minor: boolean) => Array.from({ length: 12 }, (_, step) => transposeKey(minor ? "Bm" : "B", step + 1));

const DEGREES: Record<string, string> = { I: "C", II: "D", III: "E", IV: "F", V: "G", VI: "A", VII: "B" };

/** What the numerals are in a key: I V vi in D is D A Bm. */
export function numeralChords(numerals: string[], key: string): string[] {
  const home = key.endsWith("m") ? "Cm" : "C";
  return numerals.map((numeral) => {
    const [, flat, degree, seventh] = /^(b?)([IV]+|[iv]+)(7|maj7)?$/.exec(numeral)!;
    const small = degree === degree.toLowerCase();
    const inC = DEGREES[degree.toUpperCase()] + flat + (small ? "m" : "") + (seventh ?? "");
    return transposeChord(inC, chordNotes(key)!.root, home);
  });
}

export const numeralsOf = ({ bars, sevenths }: Progression, withSevenths: boolean) => (withSevenths && sevenths) || bars;
export const barChords = (progression: Progression, key: string, sevenths: boolean) => numeralChords(numeralsOf(progression, sevenths), key);

const COMMON = ["A", "G", "C", "D", "E", "Am", "Em", "Dm"];

/** The key with the easiest shapes for the bars that are shown first. */
export function startKey(progression: Progression): string {
  const cost = (key: string) => [...new Set(barChords(progression, key, progression.seventhsFirst))].reduce((sum, chord) => sum + shapeCost(chord), 0);
  const keys = keysFor(progression.minor);
  return [...COMMON.filter((key) => keys.includes(key)), ...keys].reduce((best, key) => (cost(key) < cost(best) ? key : best));
}

/** The key an address asks for, or the one to start from. */
export function keyOr(progression: Progression, raw: string | undefined): string {
  return keysFor(progression.minor).find((key) => key === raw) ?? startKey(progression);
}

/** Easier shapes for the same sound with a capo, or null when the ones without are as easy. */
export function capoFor(chords: string[], key: string): { capo: number; chords: string[]; shapes: string; label: string } | null {
  const play = { original_key: key, capo: 0, tuning: STANDARD_TUNING, play_transpose: 0, play_capo: 0 };
  const capo = easiestCapo(chords, play, false);
  if (capo === 0) return null;
  return {
    capo, chords: chords.map((chord) => transposeChord(chord, -capo, key)), shapes: transposeKey(key, -capo), label: playLabel({ ...play, play_capo: capo }),
  };
}

/** Which bar of a progression goes on in a bar of the beat. The first bar of the beat counts in. */
export const litBar = (bar: number, length: number) => (bar === 0 ? null : (bar - 1) % length);
