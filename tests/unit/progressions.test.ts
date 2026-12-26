import assert from "node:assert/strict";
import { test } from "node:test";
import { chordNotes } from "../../src/lib/chords.ts";
import { barChords, capoFor, keyOr, keysFor, litBar, PROGRESSIONS, startKey } from "../../src/lib/progressions.ts";
import { shapeFor } from "../../src/lib/shapes.ts";

const get = (id: string) => PROGRESSIONS.find((progression) => progression.id === id)!;

// The theory once more, apart from the app's own way to move a chord.
const SCALE = [0, 2, 4, 5, 7, 9, 11];
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii"];
const KINDS: Record<string, string> = { "": "", "7": "7", maj7: "maj7" };

test("every chord of every progression is right in every key, and has a shape", () => {
  assert.equal(PROGRESSIONS.length, 18);
  assert.equal(new Set(PROGRESSIONS.map(({ id }) => id)).size, 18);
  assert.equal(new Set(PROGRESSIONS.map(({ style }) => style)).size, 5);
  let bars = 0;
  for (const progression of PROGRESSIONS) {
    assert.equal(keysFor(progression.minor).length, 12);
    for (const numerals of [progression.bars, progression.sevenths]) {
      if (!numerals) continue;
      assert.equal(numerals.length, progression.bars.length);
      for (const key of keysFor(progression.minor)) {
        const home = chordNotes(key)!.root;
        barChords(progression, key, numerals === progression.sevenths).forEach((chord, i) => {
          const [, flat, degree, seventh = ""] = /^(b?)([IVXivx]+)(7|maj7)?$/.exec(numerals[i])!;
          const { root, quality } = chordNotes(chord)!;
          const up = SCALE[ROMAN.indexOf(degree.toLowerCase())] - (flat ? 1 : 0);
          assert.equal(root, (home + up + 12) % 12, `${progression.id} ${key} ${numerals[i]} is ${chord}`);
          assert.equal(quality, (degree === degree.toLowerCase() ? "m" : "") + KINDS[seventh]);
          assert.ok(shapeFor(chord), chord);
          bars++;
        });
      }
    }
  }
  assert.equal(bars, 1968);
});

// Written out once more, from the table in the spec: a wrong numeral is a wrong song.
const ROWS = [
  "three-chords: I IV I V | I IV I V7", "rock-and-roll: I IV V IV |", "four-chords: I V vi IV |", "four-chords-minor-start: vi IV I V |", "fifties: I vi IV V |",
  "flat-seven: I bVII IV I |", "canon: I V vi iii IV I IV V |", "royal-road: IV V iii vi | IVmaj7 V7 iii7 vi",
  "blues-12: I I I I IV IV I I V IV I I | I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 I7", "blues-12-quick: I IV I I IV IV I I V IV I V | I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7",
  "blues-12-minor: i i i i iv iv i i bVI V i i | i7 i7 i7 i7 iv7 iv7 i7 i7 bVI7 V7 i7 i7", "two-five-one: ii V I I | ii7 V7 Imaj7 Imaj7",
  "turnaround: I vi ii V | Imaj7 vi7 ii7 V7", "circle-four: vi ii V I | vi7 ii7 V7 Imaj7", "ragtime: VI7 II7 V7 I |", "minor-three: i iv V i | i iv V7 i",
  "andalusian: i bVII bVI V | i bVII bVI V7", "minor-rock: i bVII bVI bVII |",
];

test("the rows are the ones of the spec", () => {
  assert.deepEqual(PROGRESSIONS.map(({ id, bars, sevenths }) => `${id}: ${bars.join(" ")} | ${sevenths?.join(" ") ?? ""}`.trim()), ROWS);
  assert.deepEqual(PROGRESSIONS.filter(({ minor }) => minor).map(({ id }) => id), ["blues-12-minor", "minor-three", "andalusian", "minor-rock"]);
});

test("the chords are the ones in the books", () => {
  assert.deepEqual(barChords(get("four-chords"), "E", false), ["E", "B", "C#m", "A"]);
  assert.equal(barChords(get("blues-12"), "A", true).join(" "), "A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 A7");
  assert.equal(barChords(get("blues-12-minor"), "Am", true).slice(-4).join(" "), "F7 E7 Am7 Am7");
  assert.deepEqual(barChords(get("andalusian"), "Am", false), ["Am", "G", "F", "E"]);
  assert.deepEqual(barChords(get("four-chords"), "G", true), ["G", "D", "Em", "C"]); // it has none with sevenths
});

test("a progression starts in the key with the easiest shapes", () => {
  assert.equal(PROGRESSIONS.map(startKey).join(" "), "A A G G G A G G A A Em A G G G Am Am Em");
  const four = get("four-chords");
  assert.deepEqual([undefined, "H", "Am", "D", "Gb"].map((raw) => keyOr(four, raw)), ["G", "G", "G", "D", "Gb"]);
  assert.deepEqual(["C#m", "C"].map((raw) => keyOr(get("andalusian"), raw)), ["C#m", "Am"]);
});

test("a capo is offered only where it makes the shapes easier", () => {
  assert.deepEqual(capoFor(["C", "F", "G"], "C"), { capo: 3, chords: ["A", "D", "E"], shapes: "A", label: "Sounds in C, capo 3, A shapes" });
  assert.equal(capoFor(["A", "D", "E"], "A"), null);
});

test("the first bar counts in, and then the bars go round", () => {
  assert.deepEqual([0, 1, 12, 13, 25].map((bar) => litBar(bar, 12)), [null, 0, 11, 0, 0]);
});
