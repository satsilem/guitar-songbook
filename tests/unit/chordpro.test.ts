import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mapBody, parseBody, parseChoFile, toWords } from "../../src/lib/chordpro.ts";
import { randomBody, seeded } from "./random.ts";

const line = (body: string) =>
  parseBody(body)[0].lines[0].map(({ chord, text }) => [chord, text]);

test("a chord stays with the text that follows it", () => {
  assert.deepEqual(line("A[G]mazing [C]grace"), [
    [null, "A"],
    ["G", "mazing "],
    ["C", "grace"],
  ]);
  assert.deepEqual(line("Hal[Am]lelujah"), [
    [null, "Hal"],
    ["Am", "lelujah"],
  ]);
});

test("a chord line with no lyric", () => {
  assert.deepEqual(line("[G] [D7]"), [
    ["G", " "],
    ["D7", ""],
  ]);
});

test("Greek lyrics stay whole", () => {
  const parts = line("Κα[Am]λημέρα [E7]σου");
  assert.deepEqual(parts, [
    [null, "Κα"],
    ["Am", "λημέρα "],
    ["E7", "σου"],
  ]);
  assert.equal(parts.map(([, text]) => text).join(""), "Καλημέρα σου");
});

test("sections carry their label", () => {
  const sections = parseBody(
    "{start_of_verse: Verse 1}\n[G]One\n\n[C]Two\n{end_of_verse}\n\n{start_of_chorus}\nLa\n{end_of_chorus}\n",
  );
  assert.deepEqual(
    sections.map((s) => [s.label, s.lines.length]),
    [
      ["Verse 1", 3],
      ["Chorus", 1],
    ],
  );
});

test("a blank line outside a section starts a new block", () => {
  assert.deepEqual(
    parseBody("one\ntwo\n\n\nthree\r\n").map((s) => s.lines.length),
    [2, 1],
  );
});

test("broken input never throws and never loses lyrics", () => {
  assert.equal(parseBody("{start_of_verse: Verse 1}\n[G]One").length, 1);
  assert.equal(parseBody("{made_up: x}\nOne")[0].lines.length, 1);
  assert.deepEqual(line("an [open bracket"), [[null, "an [open bracket"]]);
  assert.deepEqual(parseBody(""), []);
});

test("a .cho file gives the song columns", () => {
  const song = parseChoFile(
    [
      "{title: Silent Night}",
      "{artist: Gruber}",
      "{key: G}",
      "{capo: 3}",
      "{time: 6/8}",
      "{tempo: 60}",
      "{meta: tags christmas, slow}",
      "{meta: source_url https://example.org/a:b}",
      "{meta: copyright_status public_domain}",
      "",
      "{start_of_verse: Verse 1}",
      "[G]Silent",
      "{end_of_verse}",
      "",
    ].join("\n"),
  );
  assert.deepEqual(song, {
    title: "Silent Night",
    artist: "Gruber",
    original_key: "G",
    capo: 3,
    time_signature: "6/8",
    tempo_bpm: 60,
    tags: ["christmas", "slow"],
    source_url: "https://example.org/a:b",
    copyright_status: "public_domain",
    body: "{start_of_verse: Verse 1}\n[G]Silent\n{end_of_verse}",
  });
});

test("a line splits into words that keep their chords", () => {
  const words = (body: string) =>
    toWords(parseBody(body)[0].lines[0]).map((word) =>
      word.map(({ chord, text }) => (chord ? `<${chord}>` : "") + text).join("|"),
    );
  assert.deepEqual(words("A[G]mazing grace how [C]sweet"), ["A|<G>mazing ", "grace ", "how ", "<C>sweet"]);
  assert.deepEqual(words("[G] [D7]"), ["<G> ", "<D7>"]);
  assert.deepEqual(words("falling [Fm]"), ["falling ", "<Fm>"]);
  assert.deepEqual(words("  δύο [Am]λέξεις"), ["δύο ", "<Am>λέξεις"]);
  // The words start at the edge, under the first chord.
  assert.deepEqual(words("[Am] one two"), ["<Am>one ", "two"]);
  assert.deepEqual(words("  [Am]   one"), ["<Am>one"]);
  // Chords played before the words keep their own places, and so does a repeat.
  assert.deepEqual(words("[G] [D] one"), ["<G> ", "<D> ", "one"]);
  assert.deepEqual(words("[Dm7] (x4)"), ["<Dm7> ", "(x4)"]);
});

test("the map of a song is the song itself, with the place of every chord and text", () => {
  const { songs } = JSON.parse(readFileSync("tests/unit/fixtures/round1.json", "utf8")) as { songs: { body: string }[] };
  const random = seeded(1);
  const bodies = [
    ...songs.map(({ body }) => body),
    "", "a\r\n[G]b", "[[Am]x", "[]x", "[Am][G]", " [G] ", "{start_of_verse: One}\n\n[G]a\n{end_of_verse}\n{x}\nb\r\n",
    ...Array.from({ length: 2000 }, () => randomBody(random)),
  ];
  for (const body of bodies) {
    const map = mapBody(body);
    const plain = map.map(({ label, lines }) => ({ label, lines: lines.map(({ fragments }) => fragments.map(({ chord, text }) => ({ chord, text }))) }));
    assert.deepEqual(plain, parseBody(body), JSON.stringify(body));
    for (const { start, end, fragments } of map.flatMap(({ lines }) => lines)) {
      assert.ok(!/[\r\n]/.test(body.slice(start, end)) && /^(?:\r?\n|$)/.test(body.slice(end)), JSON.stringify(body));
      for (const { chord, text, at, textAt } of fragments) {
        assert.equal(body.slice(at, textAt), chord === null ? "" : `[${chord}]`);
        assert.equal(body.slice(textAt, textAt + text.length), text);
      }
      assert.equal(fragments.map(({ at, textAt, text }) => body.slice(at, textAt) + text).join(""), body.slice(start, end).trim() && body.slice(start, end));
    }
  }
});
