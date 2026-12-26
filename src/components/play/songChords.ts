import { chordsOf } from "@/lib/chordpro";
import { playLabel, shapeShift, transposeChord, tuningShift } from "@/lib/chords";
import { easiestCapo, shownChord } from "@/lib/simplify";
import type { PlaySettings } from "@/lib/song-rules";
import type { Song } from "@/lib/songs";

/** What the play settings make of a song's chords. */
export function songChords(song: Song, play: PlaySettings) {
  const state = { original_key: song.original_key, capo: song.capo, tuning: song.tuning, ...play };
  const shift = shapeShift(state);
  const all = chordsOf(song.body);
  const written = [...new Set(all)];
  const shown = (chord: string) => shownChord(chord, song.original_key, shift, play.play_simplify);
  const drawings = tuningShift(song.tuning) !== null;
  return {
    shift,
    /** Whether the stored shapes are right for the tuning of the song. */
    drawings,
    label: playLabel(state),
    changed: play.play_transpose !== 0 || play.play_capo !== song.capo,
    /** Each chord on screen, once. */
    chords: [...new Set(written.map(shown))],
    easier: written.filter((chord) => shown(chord) !== transposeChord(chord, shift, song.original_key)).length,
    easiestCapo: drawings ? easiestCapo(all, state, play.play_simplify) : null,
  };
}
export type SongChords = ReturnType<typeof songChords>;
