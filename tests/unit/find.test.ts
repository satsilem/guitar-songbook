import assert from "node:assert/strict";
import { test } from "node:test";
import { choicesIn, foldText, narrow, stylesOf, type SongRow } from "../../src/lib/find.ts";

const song = (title: string, more: Partial<SongRow> = {}): SongRow => ({
  id: title, title, artist: null, style: null, tags: [], starred: false, key: "C", play_capo: 0, easy: false, ...more,
});
const titles = (rows: SongRow[]) => rows.map(({ title }) => title);

test("letters are compared without case, accents and the last sigma", () => {
  assert.equal(foldText("Αγάπη"), "αγαπη");
  assert.equal(foldText("Μάρκος"), "μαρκοσ");
  assert.equal(foldText("José"), "jose");
});

test("a style text names its kinds", () => {
  assert.deepEqual(stylesOf("Folk rock, arpeggios"), ["folk", "rock", "fingerpicked"]);
  assert.deepEqual(stylesOf("Slow BALLAD, fingerpicked"), ["ballad", "fingerpicked"]);
  assert.deepEqual(stylesOf("Popular dance, shamrock"), []);
  assert.deepEqual(stylesOf(null), []);
});

const rows = [
  song("Apple blues", { artist: "Zed", style: "Slow blues", tags: ["x"], key: "Am", easy: true }),
  song("Berry", { artist: "The Apples", style: "Rock", starred: true, key: "Bb", tags: ["y", "x"] }),
  song("Cherry", { artist: "Ζωή", style: "An apple of a waltz", key: "Am", easy: true }),
];

test("a search looks in the title, the artist and the style, the title first", () => {
  assert.deepEqual(titles(narrow([...rows].reverse(), { q: "apple" })), ["Apple blues", "Berry", "Cherry"]);
  assert.deepEqual(titles(narrow(rows, { q: " zed  APPLE " })), ["Apple blues"]);
  assert.deepEqual(titles(narrow(rows, { q: "ζωη" })), ["Cherry"]);
  assert.deepEqual(titles(narrow(rows, { q: "waltz" })), ["Cherry"]);
  assert.deepEqual(narrow(rows, { q: "100%" }), []);
  assert.deepEqual(narrow(rows, { q: "  " }), rows);
});

test("every filter counts", () => {
  assert.deepEqual(titles(narrow(rows, { key: "Am", easy: true })), ["Apple blues", "Cherry"]);
  assert.deepEqual(titles(narrow(rows, { key: "Am", easy: true, style: "waltz" })), ["Cherry"]);
  assert.deepEqual(titles(narrow(rows, { tag: "x", starred: true })), ["Berry"]);
  assert.deepEqual(narrow(rows, { starred: true, key: "Am" }), []);
});

test("only what some song has can be chosen", () => {
  assert.deepEqual(choicesIn(rows), { tags: ["x", "y"], keys: [{ value: "Am", name: "Am" }, { value: "Bb", name: "Bb" }], styles: ["Blues", "Rock", "Waltz"].map((name) => ({ value: name.toLowerCase(), name })) });
});

test("a key written in two ways is one key", () => {
  const twice = [song("Sharp", { key: "F#" }), song("Flat", { key: "Gb" }), song("Minor", { key: "F#m" })];
  const { keys } = choicesIn(twice);
  assert.deepEqual(keys.map(({ name }) => name).toSorted(), ["F# / Gb", "F#m"]);
  assert.deepEqual(titles(narrow(twice, { key: keys.find(({ name }) => name === "F# / Gb")!.value })), ["Sharp", "Flat"]);
});
