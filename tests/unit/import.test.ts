import assert from "node:assert/strict";
import { test } from "node:test";
import { importChordsOverLyrics, parseBody, unrecognisedChords } from "../../src/lib/chordpro.ts";

const body = (...lines: string[]) => importChordsOverLyrics(lines.join("\n"));

/** Column of every chord on the first line, measured on the parsed result. */
function columns(text: string): [string, number][] {
  let column = 0;
  const found: [string, number][] = [];
  for (const { chord, text: words } of parseBody(text)[0].lines[0]) {
    if (chord) found.push([chord, column]);
    column += words.length;
  }
  return found;
}

test("chords merge into the lyric below by column", () => {
  assert.equal(body("G       C", "Amazing grace"), "[G]Amazing [C]grace");
  assert.equal(body("   C", "Hallelujah"), "Hal[C]lelujah");
});

test("every chord keeps its pasted column", () => {
  const chords = "D   A7     Bm    G      D/F#";
  const result = body(chords, "Should auld acquaintance be");
  assert.deepEqual(columns(result), [
    ["D", 0],
    ["A7", 4],
    ["Bm", 11],
    ["G", 17],
    ["D/F#", 24],
  ]);
});

test("Greek pasted in decomposed form keeps the chord on its letter", () => {
  const lyric = "Καλημέρα ήλιε";
  const result = body("     Am   E7", lyric.normalize("NFD"));
  assert.equal(result, "Καλημ[Am]έρα ή[E7]λιε");
  assert.equal(result, result.normalize("NFC"));
});

test("a chord past the end of the lyric pads with spaces", () => {
  assert.equal(body("G     C", "Oh"), "[G]Oh    [C]");
});

test("a tab counts to the next multiple of 8", () => {
  assert.equal(body("G\tC", "Amazing grace"), "[G]Amazing [C]grace");
});

test("chords with no lyric stay a chord line", () => {
  assert.equal(body("G  C   D7", "", "words here"), "[G] [C] [D7]\n\nwords here");
  assert.equal(body("G  C", "Am D", "words here"), "[G] [C]\n[Am]wor[D]ds here");
});

test("section headers become directives, each closed", () => {
  assert.equal(
    body("Verse 1", "G", "One", "", "Chorus:", "C", "Two", "", "[Verse 2]", "Three"),
    [
      "{start_of_verse: Verse 1}",
      "[G]One",
      "{end_of_verse}",
      "",
      "{start_of_chorus: Chorus}",
      "[C]Two",
      "{end_of_chorus}",
      "",
      "{start_of_verse: Verse 2}",
      "Three",
      "{end_of_verse}",
    ].join("\n"),
  );
  assert.match(body("Ρεφρέν:", "λα λα"), /^\{start_of_chorus: Ρεφρέν\}/);
});

test("unrecognised tokens are listed and kept", () => {
  assert.deepEqual(unrecognisedChords(body("G  C  Dx7", "One two three")), ["Dx7"]);
  assert.deepEqual(unrecognisedChords(body("N.C.   G", "One two")), []);
});

test("ordinary lyrics are never read as chords", () => {
  assert.equal(body("A long time ago", "Am I the one"), "A long time ago\nAm I the one");
  assert.equal(body("sing (x2) [softly]"), "sing (x2) (softly)");
});

test("text that already has inline chords passes through", () => {
  const inline = "{start_of_verse: Verse 1}\n[G]Amazing [C]grace\n{end_of_verse}";
  assert.equal(body(inline), inline);
});

test("real chord lines are recognised whatever they hold", () => {
  assert.equal(body("C6/9   G", "Hello there"), "[C6/9]Hello t[G]here");
  assert.equal(body("G  Cma7", "Hello"), "[G]Hel[Cma7]lo");
  assert.equal(body("G, C, D"), "[G] [C] [D]");
  assert.equal(body("| G | C  | D / / / |"), "[G] [C] [D]");
  assert.equal(body("G  C  x2"), "[G] [C] (x2)");
  assert.equal(body("G  C  x2", "One two"), "[G]One[C] two (x2)");
  assert.equal(body("E♭  F♯m", "Hello"), "[Eb]Hell[F#m]o");
  // Greek capital alpha and epsilon, typed on a Greek keyboard.
  assert.equal(body("\u0391m    G  \u03957"), "[Am] [G] [E7]");
});

test("a chord nobody knows is reported even when half the line is unknown", () => {
  const result = body("G  H7", "Hello there");
  assert.equal(result, "[G]Hel[H7]lo there");
  assert.deepEqual(unrecognisedChords(result), ["H7"]);
  const inline = body("[C6/9]Hello [H7]there [Am*]x [softly]");
  assert.equal(inline, "[C6/9]Hello [H7]there [Am*]x (softly)");
  assert.deepEqual(unrecognisedChords(inline), ["H7", "Am*"]);
});

test("a section label on the chord line becomes the section", () => {
  assert.equal(body("[Intro] G C D"), "{start_of_verse: Intro}\n[G] [C] [D]\n{end_of_verse}");
  assert.equal(
    body("Verse 1: Em   G", "         Hello my friend"),
    "{start_of_verse: Verse 1}\n         [Em]Hello[G] my friend\n{end_of_verse}",
  );
  assert.equal(body("Bridge over water"), "Bridge over water");
});
