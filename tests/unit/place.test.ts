import assert from "node:assert/strict";
import { test } from "node:test";
import { chordsOf, mapBody } from "../../src/lib/chordpro.ts";
import { arm, chartOf, cuts, move, openPlace, other, placesIn, remove, rename, tap, targetsOf, undo, walk, type Place } from "../../src/lib/place.ts";
import { pick, randomBody, seeded } from "./random.ts";

test("a word is cut before the letters that lead into each vowel", () => {
  for (const [word, at] of [
    ["καλημέρα", [0, 2, 4, 6]], ["καλημέρα".normalize("NFD"), [0, 2, 4, 7]], ["ΚΑΛΗΜΕΡΑ", [0, 2, 4, 6]],
    ["αϊτός", [0, 2]], ["morning", [0, 2]], ["brrr", [0]], ["42", [0]], ["don't", [0]], ["l'air", [0]], ["l'amour", [0, 3]],
    ["well-known", [0, 5]], ["(ουρανός,", [0, 3, 5]], ["👍🏽ma", [0]], ["", []],
  ] as [string, number[]][]) assert.deepEqual(cuts(word), at, word);
});

test("every piece, chord and line end can be tapped", () => {
  const targets = (line: string) => targetsOf(line).map(({ kind, at, text }) => [kind, at, text]);
  assert.deepEqual(targets("Hu[Am]mming la"), [
    ["piece", 0, "Hu"], ["chord", 2, "Am"], ["piece", 6, "mming"], ["piece", 12, "la"], ["end", 14, ""],
  ]);
  // Two chords on one piece, a chord inside a syllable, and chords with no words.
  assert.deepEqual(targets("[Am][G]la"), [["chord", 0, "Am"], ["chord", 4, "G"], ["piece", 7, "la"], ["end", 9, ""]]);
  assert.deepEqual(targets("μ[Am]έρα"), [["piece", 0, "μ"], ["chord", 1, "Am"], ["piece", 5, "έ"], ["piece", 6, "ρα"], ["end", 8, ""]]);
  assert.deepEqual(targets("[G] [D7]"), [["chord", 0, "G"], ["chord", 4, "D7"], ["end", 8, ""]]);
  assert.deepEqual(targets("  la  "), [["piece", 2, "la"], ["end", 6, ""]]);
  assert.deepEqual(targets("  "), []);
  assert.deepEqual(targets(""), []);
});

test("the chart is every part with chords and no words", () => {
  const body = "{start_of_verse: Intro}\n[Am] [G]\n\n[C]\n{end_of_verse}\n\n[F] [G]\n\n{start_of_verse: Lyrics}\n[Am]La la\n{end_of_verse}\n\nNo chords";
  assert.deepEqual(chartOf(body).map(({ label, lines }) => [label, lines.map((line) => line.map(({ chord }) => chord))]), [
    ["Intro", [["Am", "G"], [], ["C"]]], [null, [["F", "G"]]],
  ]);
  // Bars and repeats are no words.
  for (const line of ["[Am] [G] (x2)", "[Am] | [G] |", "| [Am] [G] 2x"]) assert.equal(chartOf(line).length, 1, line);
  assert.equal(chartOf("[Am] [G] ax2").length, 0);
});

const armed = (body: string, chord: string) => arm(openPlace(body), chord);
/** The text, with the chosen chord between ">" and "<". */
const shown = ({ body, selected }: Place) => (selected === null ? body : body.slice(0, selected) + body.slice(selected).replace(/^(\[[^\]]+\])/, ">$1<"));

test("the bar has each chord of the song once, in order", () => {
  const place = openPlace("[G]a [Dx7]b [G]c [Am]d [N.C.]");
  assert.deepEqual(place.bar, ["G", "Dx7", "Am", "N.C."]);
  assert.deepEqual([place.armed, place.selected, place.cursor, place.steps], [null, null, null, []]);
});

test("a tap puts the armed chord before the piece, and it stays armed", () => {
  const nothing = tap(openPlace("Humming la"), 2);
  assert.deepEqual([nothing.body, nothing.said], ["Humming la", "Choose a chord first."]);

  const one = tap(armed("Humming la", "Am"), 2);
  assert.equal(shown(one), "Hu>[Am]<mming la");
  assert.equal(shown(tap(one, 12)), "Hu[Am]mming >[Am]<la");
  assert.equal(tap(one, 6).steps.length, 1, "the same chord twice on one piece is one step");
  assert.equal(shown(tap(arm(one, "G"), 6)), "Hu[Am]>[G]<mming la");
  assert.equal(shown(tap(arm(one, "G"), 2)), "Hu>[Am]<mming la", "a tap on a chord chooses it");
  assert.equal(tap(arm(one, "G"), 2).steps.length, 1);
  assert.equal(tap(one, 3).body, one.body, "a place that is no target does nothing");
});

test("a chord goes after the last word, and after a space on a line of chords", () => {
  assert.equal(shown(tap(armed("Humming la", "Am"), 10)), "Humming la>[Am]<");
  assert.equal(shown(tap(armed("[G] [D]\nla", "Am"), 7)), "[G] [D] >[Am]<\nla");
  assert.equal(shown(tap(armed("[G] [D] ", "D"), 8)), "[G] [D] >[D]<");
  assert.equal(shown(tap(armed("[G] [D] (x2)", "C"), 12)), "[G] [D] (x2) >[C]<");
  assert.equal(shown(tap(armed("a\r\nb", "G"), 1)), "a>[G]<\r\nb");
});

test("a chosen chord moves by a letter, and past another chord as a step of its own", () => {
  let place = tap(armed("[G]Καλη", "Am"), 3);
  const trail = [shown(place)];
  for (const by of [1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1] as const) {
    place = move(place, by);
    trail.push(shown(place));
  }
  assert.deepEqual(trail, [
    "[G]>[Am]<Καλη", "[G]Κ>[Am]<αλη", "[G]Κα>[Am]<λη", "[G]Καλ>[Am]<η", "[G]Καλη>[Am]<", "[G]Καλη>[Am]<",
    "[G]Καλ>[Am]<η", "[G]Κα>[Am]<λη", "[G]Κ>[Am]<αλη", "[G]>[Am]<Καλη", ">[Am]<[G]Καλη", ">[Am]<[G]Καλη",
  ]);
  assert.match(place.said, /line/);
  const twins = tap(openPlace("[G][G]la"), 0);
  assert.deepEqual([shown(move(twins, 1)), move(twins, 1).steps.length], ["[G]>[G]<la", 0], "past its own twin nothing changes in the text");
  const nfd = "έ".normalize("NFD");
  assert.equal(shown(move(tap(armed(`${nfd}ρ`, "Am"), 0), 1)), `${nfd}>[Am]<ρ`, "a letter goes whole");
  assert.equal(move(openPlace("la"), 1).body, "la");
});

test("a chosen chord is renamed and removed", () => {
  const place = tap(armed("[G]One [D]two", "Am"), 7);
  assert.equal(shown(place), "[G]One >[D]<two");
  assert.equal(shown(rename(place)), "[G]One >[Am]<two");
  assert.equal(rename(rename(place)).steps.length, 1);
  assert.equal(remove(place).body, "[G]One two");
  assert.deepEqual([remove(place).selected, remove(place).cursor], [null, 7]);
  assert.equal(remove(tap(armed("[G] [D] [Am]", "G"), 4)).body, "[G] [Am]", "no double space is left on a line of chords");
  // Without the G, "[q[G]w]" would read as a chord named qw.
  const odd = remove(tap(openPlace("[q[G]w]"), 2));
  assert.equal(odd.body, "[q[G]w]");
  assert.match(odd.said, /song text/);
});

test("other chords join the bar when they are chords", () => {
  const place = openPlace("[G]a");
  for (const [typed, name] of [["Αm", "Am"], [" B♭ ", "Bb"], ["n.c.", "n.c."], ["F#m7b5", "F#m7b5"]]) {
    const next = other(place, typed);
    assert.deepEqual([next.bar, next.armed], [["G", name], name]);
  }
  assert.deepEqual(other(place, "G").bar, ["G"]);
  for (const typed of ["xyz", "", "A]b", "H7"]) assert.deepEqual([other(place, typed).bar, other(place, typed).armed], [["G"], null], typed);
});

test("undo goes back step by step, with the chord that was chosen", () => {
  const start = armed("Humming la", "Am");
  const place = move(tap(tap(start, 2), 12), 1);
  assert.equal(shown(place), "Hu[Am]mming l>[Am]<a");
  const back = [undo(place), undo(undo(place)), undo(undo(undo(place)))];
  assert.deepEqual(back.map(shown), ["Hu[Am]mming >[Am]<la", "Hu>[Am]<mming la", "Humming la"]);
  assert.equal(undo(back[2]).body, "Humming la");
  assert.equal(back[2].armed, "Am");
});

test("an accent on a space and a lone CR stay as they are", () => {
  assert.deepEqual(targetsOf("la \u0301 \u0301mi").map(({ at }) => at), [0, 6, 8]);
  const cr = tap(openPlace("\r[N.C.]\n"), 1);
  assert.equal(remove(cr).body, "\r[N.C.]\n", "or CR and LF would become one line break");
});

test("the arrow keys go through the song", () => {
  const steps = (place: Place, ...keys: string[]) => keys.map((key) => (place = walk(place, key)).cursor);
  assert.deepEqual(steps(openPlace("Hum two\n\n[G]three"), "ArrowRight", "ArrowRight", "ArrowDown", "ArrowRight", "End", "ArrowRight", "ArrowUp", "Home", "ArrowLeft"), [0, 4, 12, 17, 17, 17, 7, 0, 0]);
  assert.equal(walk(openPlace(""), "ArrowRight").cursor, null);
});

test("whatever is tapped, one chord changes and no letter does", () => {
  const random = seeded(7);
  const words = (body: string) => mapBody(body).flatMap(({ lines }) => lines).flatMap(({ fragments }) => fragments.map(({ text }) => text)).join("").replace(/\s/g, "");
  const labels = (body: string) => mapBody(body).map(({ label }) => label).filter(Boolean);
  const count = (body: string) => mapBody(body).flatMap(({ lines }) => lines).flatMap(({ fragments }) => fragments).filter(({ chord }) => chord !== null).length;
  let made = 0;
  for (let run = 0; run < 300; run++) {
    const first = openPlace(randomBody(random));
    let place = first;
    for (let step = 0; step < 40; step++) {
      const before = place;
      const act = pick(random, ["arm", "tap", "tap", "tap", "move", "move", "remove", "rename", "walk"]);
      if (act === "arm") place = arm(place, pick(random, ["Am", "G", "F#m7"]));
      if (act === "tap" && placesIn(place.body).length) place = tap(place, pick(random, placesIn(place.body)).at);
      if (act === "move") place = move(place, pick(random, [-1, 1] as const));
      if (act === "remove") place = remove(place);
      if (act === "rename") place = rename(place);
      if (act === "walk") place = walk(place, pick(random, ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]));

      const about = `${act} ${JSON.stringify([before.body, place.body])}`;
      assert.equal(words(place.body), words(before.body), about);
      assert.deepEqual(labels(place.body), labels(before.body), about);
      assert.equal(place.body.match(/\r/g)?.length, before.body.match(/\r/g)?.length, about);
      assert.ok(Math.abs(count(place.body) - count(before.body)) <= 1, about);
      assert.ok(place.steps.length - before.steps.length === (place.body === before.body ? 0 : 1), about);
      if (place.selected !== null) assert.match(place.body.slice(place.selected), /^\[[^[\]]+\]/, about);
      if (place.cursor !== null) assert.ok(placesIn(place.body).some(({ at }) => at === place.cursor), about);
      if (place.body !== before.body) made++;
    }
    while (place.steps.length) place = undo(place);
    assert.equal(place.body, first.body);
    assert.deepEqual(chordsOf(place.body), chordsOf(first.body));
  }
  assert.ok(made > 2000, `only ${made} steps changed something`);
});
