import assert from "node:assert/strict";
import { test } from "node:test";
import { chordNotes } from "../../src/lib/chords.ts";
import { circleKey, keyName, litWedges, relativeMinor, RING, signature, sixChords } from "../../src/lib/circle.ts";
import { keysFor } from "../../src/lib/progressions.ts";
import { shapeFor } from "../../src/lib/shapes.ts";

const kind = (chord: string) => `${chordNotes(chord)!.root} ${chordNotes(chord)!.quality}`;

test("the ring goes by fifths, with the relative minors inside it", () => {
  assert.equal(RING.join(" "), "C G D A E B Gb Db Ab Eb Bb F");
  assert.equal(RING.map(relativeMinor).join(" "), "Am Em Bm F#m C#m G#m Ebm Bbm Fm Cm Gm Dm");
  assert.deepEqual(RING.map(relativeMinor).sort(), keysFor(true).sort());
});

test("the sharps and flats are the ones at the start of a line of notes", () => {
  assert.deepEqual(RING.map(signature), [
    "no sharps or flats", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "5 sharps", "6 flats", "5 flats", "4 flats", "3 flats", "2 flats", "1 flat",
  ]);
  for (const key of RING) assert.equal(signature(relativeMinor(key)), signature(key));
});

test("the six lit keys are the six chords of the key, in every key", () => {
  for (const key of [...RING, ...RING.map(relativeMinor)]) {
    const six = sixChords(key);
    assert.deepEqual(litWedges(key).map(kind).sort(), six.map(({ chord }) => kind(chord)).sort(), key);
    assert.equal(new Set(litWedges(key)).size, 6);
    assert.equal(six[0].chord, key);
    for (const { chord } of six) assert.ok(shapeFor(chord), chord);
  }
  const shown = (key: string) => sixChords(key).map(({ numeral, chord }) => `${numeral} ${chord}`).join(", ");
  assert.equal(shown("G"), "I G, IV C, V D, vi Em, ii Am, iii Bm");
  assert.equal(shown("Am"), "i Am, iv Dm, v Em, bIII C, bVI F, bVII G");
});

test("a key is taken from the address only if it stands on the circle", () => {
  assert.deepEqual([undefined, "H", "D#", ["G", "D"], "Gb", "C#m"].map(circleKey), ["C", "C", "C", "C", "Gb", "C#m"]);
  assert.deepEqual(["Gb", "C#m"].map(keyName), ["Gb major", "C# minor"]);
});
