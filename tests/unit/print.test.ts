import assert from "node:assert/strict";
import { test } from "node:test";
import { printLabel } from "../../src/lib/chords.ts";
import { printOptions, printQuery, type PrintOptions } from "../../src/lib/print.ts";

test("the line on paper says the capo first", () => {
  const song = { original_key: "G", capo: 0, tuning: "E A D G B E", play_transpose: 0, play_capo: 0 };
  assert.equal(printLabel(song), "No capo · key of G");
  assert.equal(printLabel({ ...song, play_capo: 2 }), "Capo 2 · F shapes · sounds in G");
  assert.equal(printLabel({ ...song, play_transpose: 2, play_capo: 2 }), "Capo 2 · G shapes · sounds in A");
  assert.equal(printLabel({ ...song, capo: 3 }), "No capo · key of Bb"); // the stored capo sounds, also when it is off
});

test("the switches are read from the address, and anything odd is the default", () => {
  const normal: PrintOptions = { diagrams: true, notes: false, columns: 1 };
  assert.deepEqual(printOptions({}), normal);
  assert.deepEqual(printOptions({ diagrams: "x", notes: ["1", "1"], columns: "3" }), normal);
  assert.equal(printQuery(normal), "");
  assert.equal(printQuery({ ...normal, notes: true }), "?notes=1");
  for (const diagrams of [true, false]) {
    for (const notes of [true, false]) {
      for (const columns of [1, 2] as const) {
        const options = { diagrams, notes, columns };
        assert.deepEqual(printOptions(Object.fromEntries(new URLSearchParams(printQuery(options)))), options);
      }
    }
  }
});
