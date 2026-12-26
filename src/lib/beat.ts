// Sums for the metronome. Times are in seconds. Every beat is worked out from the start,
// never from the beat before it, so a late frame cannot add up to a drift.

import { TEMPO } from "./song-rules.ts";

export const beatTime = (start: number, beat: number, bpm: number) => start + (beat * 60) / bpm;

/** How many beats have passed, with the fraction of the one going on. */
export const beatsSince = (start: number, now: number, bpm: number) => ((now - start) * bpm) / 60;

const LATE = 0.05; // seconds a click may come late, so a slow frame does not drop its beat

/** The beat to click next. Beats missed while the page was hidden are skipped, never played late. */
export const nextBeat = (next: number, start: number, now: number, bpm: number) =>
  Math.max(next, Math.ceil(beatsSince(start, now, bpm) - (LATE * bpm) / 60));

/** 3/4 has three beats. 6/8 has two, each a dotted quarter. Without a time signature: four. */
export function beatsPerBar(time: string | null): number {
  const [, top, bottom] = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(time ?? "") ?? [];
  const count = Number(top);
  if (!count || count > 12) return 4;
  return Number(bottom) >= 8 && count > 3 && count % 3 === 0 ? count / 3 : count;
}

/** Milliseconds without a tap, after which the count starts again. */
export const PAUSE = 2000;

/** The tempo of taps at these times, in milliseconds. Null before the third tap in a row. */
export function tapTempo(times: number[]): number | null {
  const from = times.findLastIndex((time, i) => i > 0 && time - times[i - 1] > PAUSE);
  const taps = times.slice(Math.max(from, 0));
  if (taps.length < 3) return null;
  const each = (taps.at(-1)! - taps[0]) / (taps.length - 1);
  return Math.min(TEMPO.max, Math.max(TEMPO.min, Math.round(60_000 / each)));
}

/** The start that keeps the same point of the same beat after a change of tempo. */
export function rebase(start: number, now: number, from: number, to: number): number {
  return beatTime(now, -beatsSince(start, now, from), to);
}
