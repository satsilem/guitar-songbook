import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  entriesOn, matchFill, matchLists, matchSongs, readBackup, readFill, resetsByReplace, SONG_COLUMNS, standsFor, type BackupList, type BackupSong,
} from "../../src/lib/backup.ts";

const song = (n: number, change: object = {}): BackupSong => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  title: `Song ${n}`, artist: null, body: "[G]One", original_key: "G", capo: 0, time_signature: null, tempo_bpm: null, style: null,
  tags: [], source_url: null, youtube_url: null, copyright_status: "unknown", notes: "", tuning: "E A D G B E", play_transpose: 0, play_capo: 0, play_simplify: false, play_tempo: null,
  created_at: "2026-12-25T10:00:00.123456Z", updated_at: "2026-12-25T10:00:00.123456Z", starred_at: null, ...change,
});
const file = (songs: unknown[], version = 1) => JSON.stringify({ version, songs });
const refusal = (json: string) => {
  const read = readBackup(json);
  return "error" in read ? read.error : "accepted";
};

test("an export file reads back as it was written", () => {
  assert.deepEqual(readBackup(file([song(1), song(2, { notes: "Δύο\nγραμμές" })])), {
    songs: [song(1), song(2, { notes: "Δύο\nγραμμές" })],
    lists: [],
  });
  assert.deepEqual(Object.keys(song(1)).sort(), [...SONG_COLUMNS].sort());
});

test("a file from before a column was added still imports", () => {
  const read = readBackup(readFileSync("tests/unit/fixtures/round1.json", "utf8"));
  assert.ok(!("error" in read), "error" in read ? read.error : "");
  assert.equal(read.songs.length, 5);
  assert.deepEqual(read.lists, []);
  for (const old of read.songs) {
    assert.equal(old.play_simplify, false);
    assert.equal(old.play_tempo, null);
    assert.equal(old.style, null);
    assert.equal(old.youtube_url, null);
    assert.equal(old.tuning, "E A D G B E");
    assert.equal(old.starred_at, null);
    assert.deepEqual(Object.keys(old).sort(), [...SONG_COLUMNS].sort());
  }
});

test("a file that is not right is refused whole, with the reason", () => {
  assert.match(refusal("not json"), /not an export file/);
  assert.match(refusal("null"), /not an export file/);
  assert.match(refusal("[1]"), /not an export file/);
  assert.match(refusal(file([song(1)], 2)), /version 2/);
  assert.match(refusal(file(Array(2001).fill(song(1)))), /2001 songs/);
  assert.match(refusal(file([song(1), song(1)])), /Song 2, "Song 1": it is in the file twice/);
  assert.match(refusal(file([song(1), song(2), song(3, { capo: 12 })])), /Song 3, "Song 3": The capo is a fret/);
  assert.match(refusal(file([null])), /Song 1: "id" is missing or wrong/);
  for (const change of [
    { color: "red" }, { constructor: 1 }, { title: 5 }, { body: "a\0b" }, { tags: "easy" }, { tags: [1] }, { capo: "2" },
    { play_capo: 12 }, { play_transpose: -1 }, { play_tempo: 5 }, { play_simplify: 1 }, { created_at: "yesterday" }, { created_at: "2026-02-30T10:00:00.123456Z" }, { created_at: "0000-01-01T10:00:00.123456Z" }, { notes: "\ud800" }, { created_at: "2026-13-45T10:00:00.123456Z" }, { id: "1" }, { notes: null }, { tuning: null }, { starred_at: "yes" }, { starred_at: true },
  ]) {
    assert.match(refusal(file([song(1, change)])), /^Song 1.* (?:missing or wrong|not something)/, JSON.stringify(change));
  }
});

test("songs are matched by id, then by title and artist, each once", () => {
  const status = (songs: BackupSong[], library: BackupSong[]) =>
    matchSongs(songs, library).map((row) => [row.status, row.match && Number(row.match.slice(-2))]);
  assert.deepEqual(status([song(1)], []), [["new", null]]);
  assert.deepEqual(status([song(1)], [song(1, { play_transpose: 5, play_capo: 2, updated_at: "x", created_at: "y" })]), [["same", 1]]);
  assert.deepEqual(status([song(1)], [song(1, { starred_at: "2026-12-26T10:00:00.123456Z" })]), [["same", 1]]);
  assert.deepEqual(status([song(1)], [song(1, { notes: "mine" })]), [["different", 1]]);
  assert.deepEqual(status([song(1)], [song(1, { tuning: "D G C F A D" })]), [["different", 1]]);
  assert.deepEqual(status([song(1)], [song(1, { title: "Renamed" })]), [["different", 1]]);
  assert.deepEqual(status([song(7, { title: "song 1" })], [song(1)]), [["different", 1]]);
  assert.deepEqual(status([song(7, { title: "Song 1", artist: "Other" })], [song(1)]), [["new", null]]);
  // Two in the library with one name: the identical one is the match, whatever the order.
  const [a, b] = [song(1, { notes: "mine" }), song(2, { title: "Song 1" })];
  assert.deepEqual(status([song(7, { title: "Song 1" })], [a, b]), [["same", 2]]);
  assert.deepEqual(status([song(7, { title: "Song 1" })], [b, a]), [["same", 2]]);
  // Two in the file with one name: the identical one takes the library's, wherever it stands.
  assert.deepEqual(status([song(7, { title: "Song 1", notes: "other" }), song(8, { title: "Song 1" })], [song(1)]), [["new", null], ["same", 1]]);
  // Two in the file with one name: the library's song goes to its own id, never to both.
  assert.deepEqual(status([song(7, { title: "Song 1" }), song(1)], [song(1)]), [["new", null], ["same", 1]]);
  assert.deepEqual(status([song(7, { title: "Song 1" }), song(8, { title: "Song 1" })], [song(1)]), [["same", 1], ["new", null]]);
});

const own = { play_transpose: 0, play_capo: 0, play_simplify: false, play_tempo: null };
const inList = (n: number, change: object = {}) => ({ song_id: song(n).id, ...own, ...change });
const list = (n: number, songs: object[], change: object = {}): BackupList => ({
  id: `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`, name: `List ${n}`, note: "", songs: songs as BackupList["songs"],
  created_at: "2026-12-25T10:00:00.123456Z", updated_at: "2026-12-25T10:00:00.123456Z", ...change,
});

test("lists read back as written, and a wrong one is refused with its name", () => {
  const read = (lists: unknown) => readBackup(JSON.stringify({ version: 1, songs: [song(1), song(2)], lists }));
  const lists = [list(1, [inList(2, { play_transpose: 3 }), inList(1)], { note: "Αργά" }), list(2, [])];
  assert.deepEqual(read(lists), { songs: [song(1), song(2)], lists });
  const refused = (value: unknown) => {
    const answer = read(value);
    return "error" in answer ? answer.error : "accepted";
  };
  assert.match(refused("x"), /not an export file/);
  assert.match(refused(Array(201).fill(lists[1])), /201 lists/);
  assert.match(refused([list(1, []), list(1, [])]), /List 2, "List 1": it is in the file twice/);
  assert.match(refused([list(1, [inList(1), inList(3)])]), /List 1, "List 1": song 2: the file does not hold this song\. Nothing/);
  assert.match(refused([list(1, [inList(1), inList(1)])]), /song 2: it is in the list twice/);
  assert.match(refused([list(1, [inList(1, { play_capo: 12 })])]), /song 1: "play_capo" is missing or wrong/);
  assert.match(refused([list(1, [inList(1, { color: "red" })])]), /"color" is not something/);
  assert.match(refused([list(1, [null as never])]), /song 1: "song_id" is missing/);
  assert.match(refused([list(1, [], { name: " " })]), /Give the list a name/);
  assert.match(refused([list(1, [], { songs: "x" })]), /"songs" is missing or wrong/);
  assert.match(refused([null]), /List 1: "id" is missing/);
});

test("lists are matched by id, then by name, and how their songs are played counts", () => {
  const status = (theirs: BackupList, mine: BackupList[]) => {
    const [row] = matchLists({ songs: [song(1), song(2)], lists: [theirs] }, { songs: [song(1), song(2)], lists: mine });
    return [row.status, row.match && Number(row.match.slice(-2)), row.unfit];
  };
  const mine = list(1, [inList(1), inList(2)]);
  assert.deepEqual(status(mine, []), ["new", null, 0]);
  assert.deepEqual(status(mine, [{ ...mine, updated_at: "x", created_at: "y" }]), ["same", 1, 0]);
  assert.deepEqual(status(list(7, mine.songs, { name: "LIST 1" }), [list(1, mine.songs, { name: "list 1", note: "mine" })]), ["different", 1, 0]);
  assert.deepEqual(status(mine, [list(1, [inList(2), inList(1)])]), ["different", 1, 0]);
  assert.deepEqual(status(mine, [list(1, [inList(1, { play_tempo: 70 }), inList(2)])]), ["different", 1, 0]);
});

test("an entry goes to the song that stands for its own, with settings that fit it", () => {
  // The library's Song 1 has another id, another capo and other notes.
  const theirs = song(7, { title: "Song 1", capo: 3 });
  const library = [song(1, { notes: "mine" })];
  const saved = inList(7, { play_transpose: 2, play_capo: 1, play_simplify: true });
  const file = { songs: [theirs], lists: [list(1, [saved])] };
  const stands = standsFor(file.songs, library);
  assert.deepEqual(entriesOn(stands, file.lists[0], file.songs), [inList(1, { play_simplify: true })]);
  assert.equal(matchLists(file, { songs: library, lists: [] })[0].unfit, 1);
  // Kept as a copy, or in the library as it is in the file, the entry is played as saved.
  stands.set(theirs.id, song(9, { capo: 3 }));
  assert.deepEqual(entriesOn(stands, file.lists[0], file.songs), [{ ...saved, song_id: song(9).id }]);

  const mine = [list(5, [inList(1, { play_transpose: 4 })]), list(6, [inList(1, { play_capo: 3 })])];
  assert.deepEqual(resetsByReplace(file, { songs: library, lists: mine }), { [theirs.id]: 1 });

  // The same with another stored key and one capo.
  const inA = { songs: [song(1, { original_key: "A" })], lists: [list(1, [inList(1, { play_transpose: 2, play_capo: 1 })])] };
  assert.deepEqual(entriesOn(standsFor(inA.songs, [song(1)]), inA.lists[0], inA.songs), [inList(1)]);
  assert.deepEqual(resetsByReplace(inA, { songs: [song(1)], lists: mine }), { [song(1).id]: 2 });
});

test("a list is never called the same while one of its songs is another version here", () => {
  // Edited here to no capo, which started both entries again: what the file kept has to stay within reach.
  const theirs = song(1, { capo: 3 });
  const file = { songs: [theirs], lists: [list(1, [inList(1, { play_transpose: 2, play_capo: 1 })])] };
  const library = { songs: [song(1)], lists: [list(1, [inList(1)])] };
  const [row] = matchLists(file, library);
  assert.deepEqual([row.status, row.unfit], ["different", 1]);
  const inA = { ...file, songs: [song(1, { original_key: "A" })], lists: library.lists };
  assert.equal(matchLists(inA, library)[0].status, "different"); // only the key differs
  assert.equal(matchLists({ ...file, songs: [song(1, { notes: "other" })], lists: library.lists }, library)[0].status, "same");
});

const values = (n: number, change: object = {}) => ({ id: song(n).id, title: `Song ${n}`, artist: null, time_signature: "3/4", tempo_bpm: 96, style: "Folk waltz", ...change });
const fillFile = (fill: unknown[], version = 1) => JSON.stringify({ version, fill });

test("a file of values is read, and a wrong one is refused whole", () => {
  const fill = [values(1), values(2, { tempo_bpm: null, style: null })];
  assert.deepEqual(readFill(fillFile(fill)), { fill });
  assert.equal(readFill(file([song(1)])), null); // an export file
  assert.equal(readFill("not json"), null);
  const why = (json: string) => (readFill(json) as { error: string }).error;
  assert.match(why(fillFile([values(1)], 2)), /version 2/);
  assert.match(why(fillFile([values(1), values(1)])), /Song 2, "Song 1": it is in the file twice/);
  for (const change of [{ tempo_bpm: 10 }, { tempo_bpm: "96" }, { time_signature: "fast" }, { style: " " }, { style: "x".repeat(201) }, { artist: 5 }, { id: "1" }]) {
    assert.match(why(fillFile([values(1, change)])), /missing or wrong/, JSON.stringify(change));
  }
  assert.match(why(fillFile([values(1, { body: "x" })])), /"body" is not something this app knows/);
  assert.match(why(fillFile([null])), /^Song 1: /);
});

test("values go to a song still to check that has room for them", () => {
  const tagged = { tags: ["to-check"] };
  const library = [
    song(1, tagged), song(2, { ...tagged, time_signature: "4/4", tempo_bpm: 80, style: "Mine" }), song(3), song(4, { ...tagged, tempo_bpm: 80 }), song(9, { ...tagged, title: "SONG 5" }),
  ];
  const fill = [values(1), values(2), values(3), values(4, { time_signature: null, style: null }), values(5), values(6)];
  assert.deepEqual(matchFill(fill, library).map(({ status, match }) => [status, match]), [
    ["fill", song(1).id], ["full", song(2).id], ["checked", song(3).id], ["full", song(4).id], ["fill", song(9).id], ["missing", null],
  ]);
});
