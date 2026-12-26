import assert from "node:assert/strict";
import { test } from "node:test";
import { chordNotes, isChord } from "../../src/lib/chords.ts";
import { barre, BARRE_FORMS, OPEN_SHAPES, shapeCost, shapeFor, soundedNotes, type Shape } from "../../src/lib/shapes.ts";

const pc = (n: number) => ((n % 12) + 12) % 12;

/** What is wrong with a shape for a chord, worked out from the strings and frets alone. */
function faults(name: string, shape: Shape): string[] {
  const chord = chordNotes(name)!;
  const sounded = soundedNotes(shape);
  const wrong: string[] = [];
  const allowed = new Set(chord.notes.map((step) => pc(chord.root + step)));
  if (chord.bass !== null) allowed.add(chord.bass);
  for (const note of sounded) if (!allowed.has(pc(note))) wrong.push(`${name}: a note outside the chord`);
  // Only a perfect fifth may be missing; an 11 or 13 chord may also miss the 3, 9 or 11.
  const may = /^(?:m|maj)?1[13]$/.test(chord.quality) ? [7, 3, 4, 2, 5] : [7];
  const heard = new Set(sounded.map(pc));
  for (const step of chord.notes) {
    if (!may.includes(step) && !heard.has(pc(chord.root + step))) wrong.push(`${name}: ${step} is missing`);
  }
  if (pc(sounded[0]) !== (chord.bass ?? chord.root)) wrong.push(`${name}: the lowest note is not the bass`);
  return wrong;
}

/** A hand can hold it: a finger for every fretted string, in order, within four frets. */
function unplayable(name: string, { frets, fingers }: Shape): string[] {
  const wrong: string[] = [];
  const held = frets.flatMap((fret, i) => (fret !== null && fret > 0 ? [{ fret, finger: fingers[i] }] : []));
  frets.forEach((fret, i) => {
    if (Boolean(fret) !== Boolean(fingers[i])) wrong.push(`${name}: string ${i} has a fret or a finger, not both`);
  });
  for (const a of held) for (const b of held) {
    if (a.finger === b.finger && a.fret !== b.fret) wrong.push(`${name}: finger ${a.finger} on two frets`);
    if (a.finger < b.finger && a.fret > b.fret) wrong.push(`${name}: fingers ${a.finger} and ${b.finger} cross`);
  }
  // One finger over several strings lies on every string between them.
  for (const finger of [1, 2, 3, 4]) {
    const [from, to] = [fingers.indexOf(finger), fingers.lastIndexOf(finger)];
    if (from >= 0 && frets.slice(from, to).some((fret) => fret !== null && fret < frets[from]!)) wrong.push(`${name}: finger ${finger} lies on an open or lower string`);
  }
  if (Math.max(...held.map(({ fret }) => fret)) - Math.min(...held.map(({ fret }) => fret)) > 3) wrong.push(`${name}: too wide`);
  return [...new Set(wrong)];
}

test("every open shape sounds its chord and can be held", () => {
  const all = Object.entries(OPEN_SHAPES);
  assert.ok(all.length >= 45, `${all.length} shapes`);
  assert.deepEqual(all.flatMap(([name, shape]) => [...faults(name, shape), ...unplayable(name, shape)]), []);
});

test("the check itself notices a wrong shape", () => {
  const wrong = { frets: [3, 2, 0, 0, 0, 2], fingers: [3, 2, 0, 0, 0, 1] }; // Gmaj7
  assert.notDeepEqual(faults("G", wrong), []);
  assert.notDeepEqual(faults("Gmaj7", OPEN_SHAPES.G), []);
  assert.notDeepEqual(faults("C/E", OPEN_SHAPES.C), []);
});

const roots = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

test("every barre form sounds its chord on all 12 roots", () => {
  let checked = 0;
  for (const [quality, forms] of Object.entries(BARRE_FORMS)) {
    for (const [form, held] of Object.entries(forms) as ["E" | "A" | "D", Shape][]) {
      for (const root of roots) {
        const name = root + quality;
        const shape = barre(form, held, chordNotes(name)!.root);
        assert.deepEqual([...faults(name, shape), ...unplayable(name, shape)], [], `${form} form`);
        assert.ok(Math.min(...shape.frets.filter((fret) => fret !== null)) >= 1);
        checked++;
      }
    }
  }
  assert.ok(checked >= 600, `${checked} shapes`);
});

test("a chord finds its shape under any of its names", () => {
  assert.deepEqual(shapeFor("G"), { shape: OPEN_SHAPES.G, barre: false, bass: null });
  assert.deepEqual(shapeFor("A#"), shapeFor("Bb"));
  assert.deepEqual(shapeFor("Bb")!.shape.frets, [null, 1, 3, 3, 3, 1]);
  assert.deepEqual(shapeFor("F")!.shape.frets, [1, 3, 3, 2, 1, 1]);
  for (const [a, b] of [["Am7", "Amin7"], ["Am7", "A-7"], ["Cmaj7", "CM7"], ["Cmaj7", "C△7"], ["Cmaj7", "Cma7"], ["Dsus4", "Dsus"]]) {
    assert.deepEqual(shapeFor(a), shapeFor(b), b);
    assert.ok(shapeFor(a));
  }
  assert.deepEqual(shapeFor("D/F#"), { shape: OPEN_SHAPES["D/F#"], barre: false, bass: null });
  assert.deepEqual(shapeFor("Eb/G"), { ...shapeFor("Eb"), bass: "G" });
  for (const name of ["C7alt", "Dx7", "N.C.", ""]) assert.equal(shapeFor(name), null, name);
});

test("every kind of chord has a shape on every root", () => {
  const kinds = [
    "", "m", "5", "6", "7", "maj7", "add9", "6/9", "9", "maj9", "11", "13", "m6", "m7", "m9", "m11", "mmaj7", "madd9", "add11", "maj13", "m13",
    "sus2", "sus4", "7sus4", "9sus4", "dim", "dim7", "m7b5", "aug", "7#5", "7b9", "7#9", "mmaj9", "m6add9", "m9add6", "madd11", "m7#5", "maj7#11",
  ];
  const all = kinds.flatMap((kind) => roots.map((root) => root + kind));
  assert.deepEqual(all.filter((name) => !shapeFor(name)), []);
  assert.deepEqual(all.flatMap((name) => [...faults(name, shapeFor(name)!.shape), ...unplayable(name, shapeFor(name)!.shape)]), []);
});

test("the notes of a chord come from its name", () => {
  const cases: [string, number, number[]][] = [
    ["C", 0, [0, 4, 7]], ["F#m7b5", 6, [0, 3, 6, 10]], ["Bbmaj7", 10, [0, 4, 7, 11]], ["G7sus4", 7, [0, 5, 7, 10]],
    ["E+", 4, [0, 4, 8]], ["B°7", 11, [0, 3, 6, 9]], ["Cadd9", 0, [0, 4, 7, 2]], ["Am(maj7)", 9, [0, 3, 7, 11]], ["C6/9", 0, [0, 4, 7, 9, 2]],
    ["Amadd9", 9, [0, 3, 7, 2]], ["Am(add9)", 9, [0, 3, 7, 2]], ["CM", 0, [0, 4, 7]], ["C7M", 0, [0, 4, 7, 11]], ["C7+5", 0, [0, 4, 8, 10]],
    ["C9sus4", 0, [0, 5, 7, 10, 2]], ["Cadd11", 0, [0, 4, 7, 5]], ["AmM7", 9, [0, 3, 7, 11]],
  ];
  for (const [name, root, notes] of cases) {
    const chord = chordNotes(name)!;
    assert.equal(chord.root, root, name);
    assert.deepEqual([...chord.notes].sort(), [...notes].sort(), name);
  }
  assert.equal(chordNotes("D/F#")!.bass, 6);
  assert.ok(isChord("C7alt"));
  assert.equal(chordNotes("C7alt"), null);
});

test("a shape costs what it asks of the hand", () => {
  for (const [name, cost] of [["G", 0], ["D7", 0], ["Fmaj7", 0], ["Bm7", 0], ["B7", 1], ["C7", 1], ["A6", 1], ["F/C", 1], ["F", 3], ["B", 3], ["Bm", 3], ["Cdim", 3], ["Bm/F#", 3], ["Eb/Bb", 3], ["F6", 1], ["C7alt", 4]] as const) {
    assert.equal(shapeCost(name), cost, name);
  }
});
