import assert from "node:assert/strict";
import { test } from "node:test";
import { beatsPerBar, beatsSince, beatTime, nextBeat, rebase, tapTempo } from "../../src/lib/beat.ts";

test("beat 500 at 120 bpm falls at 250 seconds exactly", () => {
  assert.equal(beatTime(0, 500, 120), 250);
  assert.equal(beatTime(10, 0, 120), 10);
  assert.equal(beatsSince(10, 260, 120), 500);
});

test("the beats of a bar follow the time signature", () => {
  const cases: [string | null, number][] = [
    ["4/4", 4], ["3/4", 3], ["2/4", 2], ["6/8", 2], ["9/8", 3], ["12/8", 4], ["3/8", 3], ["5/4", 5], ["7/8", 7], ["6/4", 6],
    [" 6 / 8 ", 2], [null, 4], ["", 4], ["C", 4], ["0/4", 4], ["99/4", 4],
  ];
  for (const [time, beats] of cases) assert.equal(beatsPerBar(time), beats, String(time));
});

test("a missed beat is skipped, never clicked late", () => {
  assert.equal(nextBeat(0, 10, 10, 120), 0);
  assert.equal(nextBeat(7, 0, 3.1, 120), 7, "already booked up to 6");
  assert.equal(nextBeat(7, 0, 50.3, 120), 101, "back at beat 100.6");
  assert.equal(nextBeat(100, 0, 50.03, 120), 100, "a frame late");
  assert.equal(nextBeat(101, 0, 50.03, 120), 101, "a frame late, but 100 was clicked");
});

test("a new tempo goes on from the same point of the same beat", () => {
  const start = rebase(100, 107.25, 120, 60);
  assert.equal(beatsSince(100, 107.25, 120), 14.5);
  assert.equal(beatsSince(start, 107.25, 60), 14.5);
  assert.equal(rebase(100, 107.25, 90, 90), 100);
});

test("three taps in a row give a tempo, and a pause starts again", () => {
  assert.equal(tapTempo([]), null);
  assert.equal(tapTempo([0, 500]), null);
  assert.equal(tapTempo([0, 500, 1000]), 120);
  assert.equal(tapTempo([0, 480, 1000, 1500, 2000]), 120);
  assert.equal(tapTempo([0, 500, 1000, 3500]), null);
  assert.equal(tapTempo([0, 500, 3500, 4000, 4500]), 120);
  assert.equal(tapTempo([0, 100, 200]), 300);
});
