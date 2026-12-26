import assert from "node:assert/strict";
import { test } from "node:test";
import { chordsOf, parseBody } from "../../src/lib/chordpro.ts";
import { addLyrics, cleanLyrics, versionsOf, type LrclibRecord } from "../../src/lib/lyrics.ts";

// Every line here is made up. Real lyrics never go into the repo.
const LINES = [
  "The kettle sings to no one", "A spoon forgets the tea", "Nine buttons on the table", "And one is lent to me",
  "Οι κάλτσες στο μπαλκόνι", "Μετράνε τα πουλιά", "The ladder leans on Tuesday", "The bucket leans on rain",
  "A comb without a pocket", "Goes looking for the train",
];
const record = (over: Partial<LrclibRecord> = {}): LrclibRecord => ({
  artistName: "The Spoons", albumName: "Kitchen", duration: 185, instrumental: false, plainLyrics: LINES.join("\n"), ...over,
});
/** `count` lines nobody else has. */
const own = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name} line ${i}`);

test("copies that differ in case, accents and punctuation are one version", () => {
  const copies = [
    record(),
    record({ plainLyrics: LINES.join("\n").toUpperCase() }),
    record({ plainLyrics: LINES.join("\n").normalize("NFD").replace(/\p{M}/gu, "") }),
    record({ plainLyrics: LINES.join(",\n") + "!" }),
    record({ plainLyrics: LINES.join("\r\n\r") }),
  ];
  const versions = versionsOf([...copies, record({ artistName: "Forks", plainLyrics: own("fork", 6).join("\n") })], "");
  assert.deepEqual(versions.map(({ found, lines }) => [found, lines]), [[5, 10], [1, 6]]);
  assert.deepEqual([versions[0].artist, versions[0].album, versions[0].seconds], ["The Spoons", "Kitchen", 185]);
});

test("two texts are one version when 90% of the shorter one's lines are in the longer", () => {
  const sharing = (count: number) => record({ plainLyrics: [...LINES.slice(0, count), ...own("else", 10 - count)].join("\n") });
  assert.equal(versionsOf([record(), sharing(9)], "").length, 1);
  assert.equal(versionsOf([record(), sharing(8)], "").length, 2);
  // A part of the song is the same version, whichever comes first, and the longer text is shown.
  const part = record({ plainLyrics: LINES.slice(0, 4).join("\n") });
  assert.deepEqual(versionsOf([part, record()], "").map(({ found, lines }) => [found, lines]), [[2, 10]]);
});

test("the asked artist comes first, under his name, with his longest text", () => {
  const versions = versionsOf([
    record({ artistName: "Forks", plainLyrics: own("fork", 6).join("\n") }),
    record({ artistName: "Forks", plainLyrics: own("fork", 6).join("\n") }),
    record({ artistName: "A cover band" }),
    record({ artistName: "Σπύρος", plainLyrics: LINES.slice(0, 5).join("\n") }),
    record({ artistName: "ΣΠΥΡΟΣ", plainLyrics: LINES.slice(0, 7).join("\n") }),
  ], " σπυρος ");
  assert.deepEqual(versions.map(({ artist, lines, found }) => [artist, lines, found]), [["ΣΠΥΡΟΣ", 7, 3], ["Forks", 6, 2]]);
  assert.equal(versions[0].text, LINES.slice(0, 7).join("\n"));
});

test("a result without words is left out, and at most 5 versions are shown", () => {
  assert.deepEqual(versionsOf([
    record({ instrumental: true }), record({ plainLyrics: null }), record({ plainLyrics: " \n" }), record({ plainLyrics: "...\n♪" }),
  ], ""), []);
  const seven = Array.from({ length: 7 }, (_, i) => record({ plainLyrics: own(`song ${i}`, 4).join("\n") }));
  assert.equal(versionsOf(seven, "").length, 5);
});

test("brackets become round, so found text is never read as a chord or a command", () => {
  const cleaned = cleanLyrics("\r\n[Chorus]\r\nThe kettle [Am] sings  \r\n\r\n  {title: x}\r\n{end_of_verse}\r\nA ] loose [ one\r\n\r\n");
  assert.equal(cleaned, "(Chorus)\nThe kettle (Am) sings\n\n(title: x)\n(end_of_verse)\nA ) loose ( one");
  assert.deepEqual(chordsOf(cleaned), []);
  assert.deepEqual(parseBody(cleaned).flatMap(({ lines }) => lines.map(([part]) => part.text)), cleaned.split("\n").filter(Boolean));
  assert.equal(cleanLyrics("Ε\u0301να"), "Ένα");
  assert.equal(cleanLyrics("one\r{end_of_verse}\rtwo"), "one\n(end_of_verse)\ntwo"); // a text box makes a line break of a lone CR
});

test("a very long text is cut at the end of a line", () => {
  const line = "x".repeat(99);
  const cut = cleanLyrics(Array(250).fill(line).join("\n"));
  assert.ok(cut.length <= 20_000 && cut.length > 19_800, String(cut.length));
  assert.ok(cut.split("\n").every((one) => one === line));
  assert.equal(cleanLyrics("y".repeat(25_000)).length, 20_000);
});

const CHORDS = "{start_of_verse: Intro}\n[Am] [G]\n{end_of_verse}\n\n[F]Mine, [C]typed by hand";
const FOUND = "The kettle sings\nA spoon forgets\n\nNine buttons";
const SECTION = `{start_of_verse: Lyrics}\n${FOUND}\n{end_of_verse}`;

test("lyrics go last in a section of their own, with their gaps, and the song stays as it was", () => {
  assert.equal(addLyrics("", FOUND), SECTION);
  assert.equal(addLyrics(" \n", FOUND), SECTION);
  const added = addLyrics(CHORDS, FOUND);
  assert.equal(added, `${CHORDS}\n\n${SECTION}`);
  assert.deepEqual(chordsOf(added), chordsOf(CHORDS));
  const last = parseBody(added).at(-1)!;
  assert.equal(last.label, "Lyrics");
  assert.deepEqual(last.lines.map((line) => line.length), [1, 1, 0, 1]);
  assert.match(addLyrics("", "[Chorus]\nOne"), /\(Chorus\)/);
});

test("a second pick replaces lyrics without chords and never those with one", () => {
  const after = "{start_of_verse: Outro}\n[G]End\n{end_of_verse}";
  assert.equal(addLyrics(`${CHORDS}\n\n{start_of_verse: Lyrics}\nOld words\n{end_of_verse}\n\n${after}`, FOUND), `${CHORDS}\n\n${SECTION}\n\n${after}`);

  const mine = "{start_of_verse: Lyrics}\nOld [Am]words\n{end_of_verse}";
  assert.equal(addLyrics(mine, FOUND), `${mine}\n\n${SECTION}`);
  // Now there are two: the next pick takes the one without chords.
  assert.equal(addLyrics(addLyrics(mine, "Second words"), FOUND), `${mine}\n\n${SECTION}`);
  // "$&" in a text is only text.
  assert.match(addLyrics(SECTION, "Costs $& $1"), /^Costs \$& \$1$/m);
});

test("chords typed without brackets, or with half of one, are not replaced either", () => {
  for (const line of ["Am    G", "Am]Words of mine", "[Words of mine", "| Am | G | x2"]) {
    const mine = `{start_of_verse: Lyrics}\n${line}\nMade up words\n{end_of_verse}`;
    assert.equal(addLyrics(mine, FOUND), `${mine}\n\n${SECTION}`, line);
  }
});

test("a Lyrics section without its own end is left alone", () => {
  for (const open of [
    "{start_of_verse: Lyrics}\nWords with no end",
    "{start_of_verse: Lyrics}\nWords\n{start_of_chorus: Chorus}\nMore words\n{end_of_chorus}",
    "{start_of_verse: Lyrics}\nWords\n{soc}\nMore words\n{eoc}\n{end_of_verse}",
    "{start_of_verse: Lyrics}\nWords\n{start_of_verse: Two}\n[Am]More\n{end_of_verse}",
  ]) assert.equal(addLyrics(open, FOUND), `${open}\n\n${SECTION}`);
});
