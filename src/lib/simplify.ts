// Easier chords. Nothing here changes a stored song.
import { chordsOf } from "./chordpro.ts";
import { chordNotes, shapeShift, transposeChord, tuningShift, type PlayState } from "./chords.ts";
import { shapeCost } from "./shapes.ts";

// The plain chords, each with the notes a chord must hold to become it. Diminished and
// augmented chords have no perfect fifth, so they match none and stay.
const PLAIN: [string, number[]][] = [["", [0, 4, 7]], ["m", [0, 3, 7]], ["sus4", [0, 5, 7]]];

const noBass = (chord: string) => chord.replace(/\/[A-G][#b]?$/, "");

/** The plain chord made of this chord's own notes, easy or not, else the chord without its slash bass. */
export function plainTriad(chord: string): string {
  const made = chordNotes(chord);
  const plain = made && PLAIN.find(([, inside]) => inside.every((note) => made.notes.includes(note)));
  // A plain chord under another name, like Cmaj or Dsus, is left as it is written.
  return plain && plain[0] !== made.quality ? /^[A-G][#b]?/.exec(chord)![0] + plain[0] : noBass(chord);
}

/** The plain chord, else the chord without its slash bass. Never one that is harder to play. */
export function simplifyChord(chord: string): string {
  if (!chordNotes(chord)) return chord;
  return [plainTriad(chord), noBass(chord)].find((easy) => shapeCost(easy) <= shapeCost(chord)) ?? chord;
}

/** The chord as the song shows it now. */
export function shownChord(chord: string, songKey: string, shift: number, simplify: boolean): string {
  const moved = transposeChord(chord, shift, songKey);
  return simplify ? simplifyChord(moved) : moved;
}

/**
 * Whether a song can be played as it is now without a barre chord, or one as hard: see shapeCost().
 * False when that is not known: a chord or a tuning without a drawing, or no chords at all.
 */
export function noBarre(song: PlayState & { body: string; play_simplify: boolean }): boolean {
  const chords = [...new Set(chordsOf(song.body))];
  const cost = (chord: string) => shapeCost(shownChord(chord, song.original_key, shapeShift(song), song.play_simplify));
  return chords.length > 0 && tuningShift(song.tuning) !== null && chords.every((chord) => cost(chord) <= 1);
}

const CAPOS = [0, 1, 2, 3, 4, 5, 6, 7];

/** The capo with the easiest shapes for the same sound. A tie goes to the current one, then the stored one, then the lowest. */
export function easiestCapo(chords: string[], play: Omit<PlayState, "tuning">, simplify: boolean): number {
  const cost = (capo: number) =>
    chords.reduce((sum, chord) => sum + shapeCost(shownChord(chord, play.original_key, shapeShift({ ...play, play_capo: capo }), simplify)), 0);
  const costs = CAPOS.map(cost);
  const best = CAPOS.filter((capo) => costs[capo] === Math.min(...costs));
  return [play.play_capo, play.capo].find((capo) => best.includes(capo)) ?? best[0];
}
