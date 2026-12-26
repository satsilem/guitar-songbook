import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parseChoFile } from "../../src/lib/chordpro.ts";
import { transposeChord, transposeKey } from "../../src/lib/chords.ts";
import { barChords, PROGRESSIONS } from "../../src/lib/progressions.ts";
import { movesIn, searchUrl, similarSongs, songsWith, type Likeness } from "../../src/lib/similar.ts";

const seeds: Likeness[] = readdirSync("db/seeds").map((file) => {
  const song = parseChoFile(readFileSync(`db/seeds/${file}`, "utf8"));
  return { ...song, id: file, tuning: "E A D G B E" };
});
const make = (body: string, change: Partial<Likeness> = {}): Likeness => ({ id: body, title: body, artist: null, body, original_key: "G", capo: 0, tuning: "E A D G B E", tempo_bpm: null, ...change });
const like = (title: string) => similarSongs(seeds.find((song) => song.title === title)!, seeds).map((song) => `${song.title}: ${song.reason}`);

test("the five songs find each other for the right reason", () => {
  assert.deepEqual(like("Amazing Grace"), ["Silent Night: shares 3 of your 4 chords", "Auld Lang Syne: similar pattern in another key, close tempo"]);
  assert.deepEqual(like("Greensleeves"), ["Danny Boy: shares 4 of your 5 chords, close tempo"]);
});

test("a song has the same pattern in every key and with every capo", () => {
  for (const song of seeds) {
    for (let step = 1; step < 12; step++) {
      const body = song.body.replace(/\[([^\]]+)\]/g, (_, chord) => `[${transposeChord(chord, step, song.original_key)}]`);
      const moved = { ...song, id: "moved", body, original_key: transposeKey(song.original_key, step), capo: step % 5, tempo_bpm: null };
      assert.ok(movesIn(song).size > 0);
      assert.deepEqual(movesIn(moved), movesIn(song), `${song.title} ${step} up`);
      assert.equal(similarSongs(song, [moved]).length, 1);
    }
  }
  // Nothing in common but the steps.
  const [only] = similarSongs(make("[G]a [C]b [D]c [G]d"), [make("[Db]a [Gb]b [Ab7]c [Db]d", { original_key: "Db" })]);
  assert.equal(only.reason, "same pattern in another key");
  // The capo counts for the key that sounds: G shapes at capo 6 are in Db too.
  const [here] = similarSongs(make("[G]a [C]b [D]c [G]d", { capo: 6 }), [make("[Db]a [Gb]b [Ab7]c [Db]d", { original_key: "Db" })]);
  assert.equal(here.reason, "same pattern");
  // So does the tuning: G shapes a whole step down are in F.
  const [down] = similarSongs(make("[G]a [C]b [D]c [G]d", { tuning: "D G C F A D" }), [make("[F]a [Bb]b [C7]c [F]d", { original_key: "F" })]);
  assert.equal(down.reason, "same pattern");
  // Am, F, C, G is one pattern, whether the song is said to be in C or in Am.
  const steps = "[Bm]a [G]b [D]c [A]d";
  assert.equal(similarSongs(make("[Am]a [F]b [C]c [G]d", { original_key: "Am" }), [make(steps, { original_key: "D" })])[0].reason, "same pattern in another key");
});

test("the best come first, at most five, and only those alike enough", () => {
  const song = make("[G]a [C]b [D]c", { tempo_bpm: 100 });
  const twin = (title: string, tempo_bpm: number | null) => make("[G]x [C]y [D]z", { id: title, title, tempo_bpm });
  assert.deepEqual(similarSongs(song, [twin("B", null), twin("A", 84), twin("C", 85), song]).map(({ title, reason }) => [title, reason]), [
    ["C", "same 3 chords, close tempo"], ["A", "same 3 chords"], ["B", "same 3 chords"],
  ]);
  assert.equal(similarSongs(song, "abcdefg".split("").map((title) => twin(title, null))).length, 5);
  assert.deepEqual(similarSongs(song, [make("[Ebm]x [Bbm]y", { tempo_bpm: 100 })]), []);
  // Half is enough, a little less is not: 2 of 4 chords, then 5 of 11.
  assert.equal(similarSongs(make("[G]a [C]b [D]c"), [make("[C]a [G]b [Em]c")])[0].reason, "shares 2 of your 3 chords");
  const eight = (chords: string) => make(chords.split(" ").map((chord) => `[${chord}]x`).join(" "));
  assert.deepEqual(similarSongs(eight("G C D E A Fm Bbm Ebm"), [eight("A G E C D F#m C#m G#m")]), []);
  assert.deepEqual(similarSongs(make("words only"), [...seeds, make("other words")]), []);
  // G7 counts as G; a chord the app does not know is left out.
  assert.equal(similarSongs(song, [make("[G7]x [C/E]y [D]z [Dx7]w")])[0].reason, "same 3 chords");
});

test("a progression finds the songs that have it in one run, in any key", () => {
  const found = PROGRESSIONS.flatMap((progression) => {
    const key = progression.minor ? "Cm" : "C";
    const titles = songsWith(barChords(progression, key, false), key, seeds).map(({ title }) => title);
    return titles.length ? [[progression.id, ...titles]] : [];
  });
  assert.deepEqual(found, [["three-chords", "Auld Lang Syne", "Silent Night"], ["fifties", "Danny Boy"], ["andalusian", "Greensleeves"]]);
  // Its chords in another order are another progression, and a chord twice in a row is one.
  const four = ["C", "G", "Am", "F"];
  const titles = (body: string, original_key = "G") => songsWith(four, "C", [make(body, { original_key })]).length;
  assert.deepEqual([titles("[G]a [D]b [Dsus4]c [D]d [Em]e [C]f"), titles("[G]a [Dsus2]b [Em]c [C]d"), titles("[G]a [D]b [Dx7]c [Em]d [C]e")], [1, 0, 0]);
  assert.deepEqual(songsWith(four, "C", ["b", "c", "a"].map((title) => make("[G]a [D]b [Em]c [C]d", { title }))).map(({ title }) => title), ["a", "b", "c"]);
  assert.deepEqual([titles("[G]a [G]b [D7]c [Em]d [C]e"), titles("[G]a [Em]b [D]c [C]d"), titles("[C]a [G]b [Am]c [F]d", "Am")], [1, 0, 1]);
  assert.equal(songsWith(four, "C", Array.from({ length: 12 }, (_, i) => make("[G]a [D]b [Em]c [C]d", { id: String(i) }))).length, 10);
});

test("three hundred songs are quick", () => {
  const many = Array.from({ length: 300 }, (_, i) => ({ ...seeds[i % 5], id: String(i) }));
  const start = performance.now();
  similarSongs(seeds[0], many);
  assert.ok(performance.now() - start < 1000);
});

test("the search holds the title and the artist, whatever is in them", () => {
  const asked = (title: string, artist: string | null) => new URL(searchUrl(title, artist)).searchParams.get("q");
  assert.equal(asked("Rock & Roll #1", "Ένας Τραγουδιστής"), 'songs like "Rock & Roll #1" Ένας Τραγουδιστής');
  assert.equal(asked("One", null), 'songs like "One"');
  assert.equal(new URL(searchUrl("a&b=c", "x")).searchParams.size, 1);
});
