import assert from "node:assert/strict";
import { test } from "node:test";
import { chordNotes } from "../../src/lib/chords.ts";
import { easiestCapo, noBarre, simplifyChord } from "../../src/lib/simplify.ts";
import { shapeCost } from "../../src/lib/shapes.ts";

test("a chord becomes the plain chord inside it", () => {
  const cases: Record<string, string> = {
    C7: "C", Cmaj7: "C", C6: "C", D9: "D", A11: "A", G13: "G", Cadd9: "C",
    Am7: "Am", Am6: "Am", Am9: "Am", Am11: "Am", G7sus4: "Gsus4",
    "D/F#": "D", "C/G": "C", "Am7/G": "Am", "Eb/G": "Eb", "Bb7": "Bb", Amadd9: "Am",
    // The triad is harder, so only the bass goes.
    "Fmaj7/A": "Fmaj7", "B7/F#": "B7", "Bm7/A": "Bm7",
  };
  for (const [from, to] of Object.entries(cases)) assert.equal(simplifyChord(from), to, from);
});

test("a song is without barre chords as it is played now", () => {
  const song = { original_key: "C", capo: 0, tuning: "E A D G B E", play_transpose: 0, play_capo: 0, play_simplify: false };
  const easy = (body: string, more = {}) => noBarre({ ...song, body, ...more });
  assert.equal(easy("[G]la [C]la [D]la [B7]la"), true);
  for (const chord of ["F", "Bm", "Ebm/C", "Dx7"]) assert.equal(easy(`[G]la [${chord}]la`), false, chord);
  assert.equal(easy("[C]la [N.C.]la"), true);
  assert.equal(easy("la"), false);
  // One step up makes barres of C and G, a capo makes them open again.
  assert.equal(easy("[C]la [G]la", { play_transpose: 1 }), false);
  assert.equal(easy("[C]la [G]la", { play_transpose: 1, play_capo: 1 }), true);
  assert.equal(easy("[C]la", { tuning: "D A D G B E" }), false);
  assert.equal(easy("[C]la", { tuning: "D G C F A D" }), true);
  assert.equal(easy("[Bm7b5]la [Gm7/D]la"), false);
});

test("a chord that would sound wrong or get harder stays", () => {
  for (const chord of ["C", "Am", "Dsus4", "Dsus2", "E5", "Bdim", "Bm7b5", "B°7", "Caug", "C7alt", "Dx7", "N.C.", "Cmaj", "C-", "Esus"]) {
    assert.equal(simplifyChord(chord), chord);
  }
  for (const chord of ["B7", "Fmaj7", "Bm7", "F/C"]) assert.equal(simplifyChord(chord), chord);
});

test("nothing is added to a chord, and nothing gets harder", () => {
  const suffixes = ["", "m", "7", "maj7", "6", "9", "11", "13", "add9", "m7", "m6", "m9", "m11", "7sus4", "sus4", "dim", "aug", "m7b5", "7b9", "6/9"];
  for (const root of ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]) {
    for (const suffix of suffixes) {
      const chord = root + suffix;
      const easy = simplifyChord(chord);
      const [before, after] = [chordNotes(chord)!, chordNotes(easy)!];
      assert.equal(after.root, before.root, chord);
      assert.ok(after.notes.every((note) => before.notes.includes(note)), `${chord} to ${easy}`);
      assert.ok(shapeCost(easy) <= shapeCost(chord), `${chord} to ${easy}`);
      assert.equal(simplifyChord(easy), easy);
    }
  }
});

test("the easiest capo keeps the sound", () => {
  // Silent Night: G, D7 and C at capo 3, so it sounds in Bb.
  const silent = (play_capo: number) => ({ original_key: "G", capo: 3, play_transpose: 0, play_capo });
  const chords = ["G", "D7", "G", "C", "G"];
  assert.equal(easiestCapo(chords, silent(0), false), 3, "tied with 1: the stored one wins");
  assert.equal(easiestCapo(chords, silent(1), false), 1, "the current one wins a tie");
  // F, Bb and C are D, G and A at capo 3. At capo 1 they are E, A and B, and B is a barre.
  const f = { original_key: "F", capo: 0, play_transpose: 0, play_capo: 0 };
  assert.equal(easiestCapo(["F", "Bb", "C"], f, false), 3);
  assert.equal(easiestCapo(["Dx7"], f, false), 0);
  assert.equal(easiestCapo([], { ...f, play_capo: 9 }, false), 0);
  // With easier chords on, C7 counts as C and costs nothing.
  const c = { original_key: "C", capo: 0, play_transpose: 0, play_capo: 0 };
  assert.equal(easiestCapo(["C7", "G"], c, true), 0);
  assert.notEqual(easiestCapo(["C7", "G"], c, false), 0);
});
