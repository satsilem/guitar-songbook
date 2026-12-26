// Songs of the library that are played like another one. Pure: from the stored songs, never from how they were last played.
import { chordsOf } from "./chordpro.ts";
import { chordNotes, soundingKey } from "./chords.ts";
import { plainTriad, simplifyChord } from "./simplify.ts";

export type Likeness = { id: string; title: string; artist: string | null; body: string; original_key: string; capo: number; tuning: string; tempo_bpm: number | null };
export type Similar = { id: string; title: string; artist: string | null; reason: string };

const ENOUGH = 0.5; // the lowest score that is shown
const MOST = 5; // songs shown
const CLOSE = 0.15; // how far apart two close tempos are, as a part of the faster one

/** Chords as root and kind, so F# and Gb are one. Without the slash bass and the kinds the app does not know. */
function kindsOf(chords: string[], plain: (chord: string) => string): { root: number; name: string }[] {
  return chords.flatMap((chord) => {
    const made = chordNotes(plain(chord));
    return made ? [{ root: made.root, name: `${made.root} ${made.quality}` }] : [];
  });
}

/** Chords counted from the home note, so they are the same in every key and with any capo. Plain, and a repeated one once. */
export function stepsOf(chords: string[], key: string): string[] {
  const home = chordNotes(key)!.root + (key.endsWith("m") ? 3 : 0); // a minor key has the chords of the major one above it
  return kindsOf(chords, plainTriad)
    .map(({ root, name }) => name.replace(/^\d+/, String((root - home + 24) % 12)))
    .filter((step, i, all) => step !== all[i - 1]);
}

/** The steps from chord to chord. */
export function movesIn({ body, original_key }: Pick<Likeness, "body" | "original_key">): Set<string> {
  const steps = stepsOf(chordsOf(body), original_key);
  return new Set(steps.slice(1).map((step, i) => `${steps[i]}, ${step}`));
}

const MOST_WITH = 10; // songs shown with a progression

/** The steps in one line of text. A chord the app does not know breaks a run, and a sus chord beside its own plain one does not. */
function runOf(chords: string[], key: string): string {
  const made = chords.map((chord) => chordNotes(plainTriad(chord)));
  const isSus = (i: number) => made[i]?.quality.startsWith("sus") ?? false;
  const joins = (i: number, beside: number) => made[beside]?.root === made[i]!.root && !isSus(beside);
  const steps = chords.flatMap((chord, i) => (!made[i] ? ["?"] : isSus(i) && (joins(i, i - 1) || joins(i, i + 1)) ? [] : stepsOf([chord], key)));
  return `, ${steps.filter((step, i) => step !== steps[i - 1]).join(", ")}, `;
}

/** The songs that have these chords one after the other, in any key, by title. */
export function songsWith(chords: string[], key: string, library: Likeness[]): { id: string; title: string }[] {
  const run = runOf(chords, key);
  return library
    .filter(({ body, original_key }) => runOf(chordsOf(body), original_key).includes(run))
    .map(({ id, title }) => ({ id, title }))
    .sort((a, b) => a.title.localeCompare(b.title))
    .slice(0, MOST_WITH);
}

const shared = <T>(a: Set<T>, b: Set<T>) => [...a].filter((item) => b.has(item)).length;

/** Which part of everything in the two sets is in both, from 0 to 1. */
function overlap<T>(a: Set<T>, b: Set<T>): number {
  const both = shared(a, b);
  return both && both / (a.size + b.size - both);
}

const features = (song: Likeness) => ({
  shapes: new Set(kindsOf(chordsOf(song.body), simplifyChord).map(({ name }) => name)),
  moves: movesIn(song),
});

/** The songs most like this one, the best first, each with the reason. */
export function similarSongs(song: Likeness, library: Likeness[]): Similar[] {
  const its = features(song);
  const sounding = (one: Likeness) => chordNotes(soundingKey(one, 0))!;
  const found = library.flatMap((other) => {
    if (other.id === song.id) return [];
    const { shapes, moves } = features(other);
    const byShapes = overlap(its.shapes, shapes);
    const byMoves = overlap(its.moves, moves);
    const score = Math.max(byShapes, byMoves);
    if (score < ENOUGH) return [];
    const [a, b] = [song.tempo_bpm, other.tempo_bpm];
    const close = a !== null && b !== null && Math.abs(a - b) <= CLOSE * Math.max(a, b);
    const [here, there] = [sounding(song), sounding(other)];
    const elsewhere = here.root !== there.root || here.quality !== there.quality ? " in another key" : "";
    const reason =
      byShapes === 1
        ? `same ${shapes.size === 1 ? "chord" : `${shapes.size} chords`}`
        : byShapes >= ENOUGH
          ? `shares ${shared(its.shapes, shapes)} of your ${its.shapes.size} chords`
          : `${byMoves === 1 ? "same" : "similar"} pattern${elsewhere}`;
    return [{ score, close, song: { id: other.id, title: other.title, artist: other.artist, reason: close ? `${reason}, close tempo` : reason } }];
  });
  return found
    .sort((a, b) => b.score - a.score || Number(b.close) - Number(a.close) || a.song.title.localeCompare(b.song.title))
    .slice(0, MOST)
    .map((item) => item.song);
}

/** A web search for new songs like this one. The title and the artist are all it holds. */
export function searchUrl(title: string, artist: string | null): string {
  return `https://www.google.com/search?${new URLSearchParams({ q: ["songs like", `"${title}"`, artist].filter(Boolean).join(" ") })}`;
}
