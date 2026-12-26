import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isChord,
  playLabel,
  printLabel,
  shapeShift,
  soundingKey,
  suggestKey,
  transposeChord,
  transposeKey,
  tuningShift,
} from "../../src/lib/chords.ts";

const steps = Array.from({ length: 12 }, (_, i) => i);
const move = (chords: string, shift: number, key: string) =>
  chords
    .split(" ")
    .map((chord) => transposeChord(chord, shift, key))
    .join(" ");

test("the 12 major keys", () => {
  assert.equal(
    steps.map((n) => transposeKey("C", n)).join(" "),
    "C Db D Eb E F Gb G Ab A Bb B",
  );
});

test("the 12 minor keys", () => {
  assert.equal(
    steps.map((n) => transposeKey("Am", n)).join(" "),
    "Am Bbm Bm Cm C#m Dm Ebm Em Fm F#m Gm G#m",
  );
});

test("the chords of every key are written on seven different letters", () => {
  const major = ["C", "Dm", "Em", "F", "G", "Am", "Bdim"];
  const minor = ["Am", "Bdim", "C", "Dm", "Em", "F", "G"];
  // Cb is always written B, so Gb and Ebm (six flats) use the letter B twice.
  const letters = (key: string) => (["Gb", "Ebm"].includes(key) ? 6 : 7);
  for (const [chords, from] of [[major, "C"], [minor, "Am"]] as const) {
    for (const shift of steps) {
      const key = transposeKey(from, shift);
      const moved = chords.map((chord) => transposeChord(chord, shift, from));
      assert.equal(new Set(moved.map((chord) => chord[0])).size, letters(key), `${key}: ${moved}`);
      assert.doesNotMatch(moved.join(" "), /Cb|Fb|E#|B#/, key);
    }
  }
});

test("chords from outside the key are written as a musician would", () => {
  assert.equal(move("E/G# E7", 5, "Am"), "A/C# A7");
  assert.equal(move("B/D#", 3, "Em"), "D/F#");
  assert.equal(move("C G/B", 10, "D"), "Bb F/A");
  assert.equal(move("Eb Bb", 7, "C"), "Bb F");
  assert.equal(move("Eb Ab Bb", 2, "C"), "F Bb C");
  assert.equal(move("C#dim F#m7b5 G#dim", 5, "C"), "F#dim Bm7b5 C#dim");
  assert.equal(move("Am/G# Am/G Am/F#", 5, "Am"), "Dm/C# Dm/C Dm/B");
});

test("chords inside and outside the key", () => {
  assert.equal(move("C7 F Fm D7 G7", 4, "C"), "E7 A Am F#7 B7");
  assert.equal(move("Fm D7 G7", 3, "C"), "Abm F7 Bb7");
  assert.equal(move("Fm", 1, "C"), "Gbm");
  assert.equal(move("G C D7 Em", 11, "G"), "Gb B Db7 Ebm");
  assert.equal(move("E7 C", -1, "Am"), "D#7 B");
  assert.equal(move("E7 F", 3, "Am"), "G7 Ab");
});

test("slash chords move root and bass together", () => {
  assert.equal(move("D/F#", 2, "D"), "E/G#");
  assert.equal(move("D/F# Bm", 1, "D"), "Eb/G Cm");
});

test("the suffix is copied untouched", () => {
  assert.equal(move("Cmaj7 Gsus4 Bdim Cadd9 C7b9", 2, "C"), "Dmaj7 Asus4 C#dim Dadd9 D7b9");
});

test("0 and full octaves return the chord as typed", () => {
  for (const shift of [0, 12, -12, 24]) {
    assert.equal(move("A# Bb/D N.C.", shift, "F"), "A# Bb/D N.C.");
    assert.equal(transposeKey("A#", shift), "A#");
  }
});

test("up and back down returns the same sound", () => {
  for (const shift of steps.slice(1)) {
    const up = transposeKey("G", shift);
    assert.equal(transposeChord(transposeChord("D7", shift, "G"), -shift, up), "D7");
  }
});

test("unrecognised chords are left as typed", () => {
  // The last one starts with a Greek capital alpha.
  for (const text of ["N.C.", "H7", "Am/X", "\u0391m", "", "Dx7", "grace"]) {
    assert.equal(isChord(text), false, text);
    assert.equal(transposeChord(text, 5, "C"), text);
  }
  for (const text of ["A", "Bbm7", "F#m7b5", "C/E", "Gsus4", "Edim7", "Caug", "D7#9", "Em(maj7)", "C6/9", "G7/13", "Cma7", "Cmi7", "C7alt", "C△7"]) {
    assert.equal(isChord(text), true, text);
  }
});

test("capo changes the shapes, transpose changes the sound", () => {
  const song = { original_key: "G", capo: 3, tuning: "E A D G B E" };
  const stored = { ...song, play_transpose: 0, play_capo: 3 };
  assert.equal(shapeShift(stored), 0);
  assert.equal(playLabel(stored), "Sounds in Bb, capo 3, G shapes");

  const open = { ...song, play_transpose: 0, play_capo: 0 };
  assert.equal(shapeShift(open), 3);
  assert.equal(transposeChord("D7", shapeShift(open), "G"), "F7");
  assert.equal(playLabel(open), "Sounds in Bb, no capo, Bb shapes");

  const up = { ...song, play_transpose: 2, play_capo: 3 };
  assert.equal(shapeShift(up), 2);
  assert.equal(playLabel(up), "Sounds in C, capo 3, A shapes");
});

test("a tuning moves the key that sounds, never the shapes", () => {
  for (const [tuning, shift] of [
    ["E A D G B E", 0], ["D G C F A D", 10], ["D# G# C# F# A# D#", 11], ["Eb Ab Db Gb Bb Eb", 11], ["F Bb Eb Ab C F", 1],
    ["D A D G B E", null], ["D A D G A D", null], ["D G C F A E", null],
  ] as const) assert.equal(tuningShift(tuning), shift, tuning);

  const song = { original_key: "Bm", capo: 0, tuning: "D G C F A D" };
  assert.equal(soundingKey(song, 0), "Am");
  assert.equal(soundingKey(song, 2), "Bm");
  assert.equal(soundingKey({ ...song, tuning: "D A D G B E" }, 0), "Bm");

  const play = { ...song, play_transpose: 0, play_capo: 0 };
  assert.equal(playLabel(play), "Sounds in Am, tuned D G C F A D (whole step down), no capo, Bm shapes");
  assert.equal(playLabel({ ...play, play_capo: 2 }), "Sounds in Am, tuned D G C F A D (whole step down), capo 2, Am shapes");
  assert.equal(playLabel({ ...play, play_transpose: 2 }), "Sounds in Bm, tuned D G C F A D (whole step down), no capo, C#m shapes");
  assert.equal(shapeShift({ ...play, play_transpose: 2 }), 2);
  assert.equal(printLabel(play), "Tuned D G C F A D (whole step down) · No capo · Bm shapes · sounds in Am");
  assert.equal(printLabel({ ...play, tuning: "D A D G B E" }), "Tuned D A D G B E (drop D) · No capo · Bm shapes · sounds in Bm");
  assert.equal(printLabel({ ...play, tuning: "D A D G A D", play_capo: 2 }), "Tuned D A D G A D · Capo 2 · Am shapes · sounds in Bm");
  assert.equal(printLabel({ ...play, tuning: "Eb Ab Db Gb Bb Eb" }), "Tuned Eb Ab Db Gb Bb Eb (half step down) · No capo · Bm shapes · sounds in Bbm");
});

test("a key is suggested from the first chord", () => {
  assert.equal(suggestKey("Am7"), "Am");
  assert.equal(suggestKey("D/F#"), "D");
  assert.equal(suggestKey("Cmaj7"), "C");
  assert.equal(suggestKey("Cma7"), "C");
  assert.equal(suggestKey("Cmi7"), "Cm");
  assert.equal(suggestKey("Bbm"), "Bbm");
  assert.equal(suggestKey("Bdim"), "B");
  assert.equal(suggestKey("N.C."), null);
});
