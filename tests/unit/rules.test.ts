import assert from "node:assert/strict";
import { test } from "node:test";
import { shapeShift } from "../../src/lib/chords.ts";
import { capoStep, checkList, checkSong, chordsUrl, fitPlay, listenUrl, searchWords, type SongInput } from "../../src/lib/song-rules.ts";

const good: SongInput = {
  title: "  A song ", artist: " ", body: "[G]One\r\ntwo  \n", original_key: "G", capo: 2, time_signature: "3/4",
  tempo_bpm: 90, tags: [" Easy", "easy", ""], source_url: "", style: " Slow waltz ", youtube_url: " ", copyright_status: "", notes: " Slow ", tuning: "",
};

test("a song is tidied, and a tidy song stays as it is", () => {
  const checked = checkSong(good);
  assert.ok(!("error" in checked));
  assert.deepEqual(checked.song, {
    title: "A song", artist: null, body: "[G]One\ntwo", original_key: "G", capo: 2, time_signature: "3/4",
    tempo_bpm: 90, tags: ["easy"], source_url: null, style: "Slow waltz", youtube_url: null, copyright_status: "unknown", notes: "Slow", tuning: "E A D G B E",
  });
  assert.deepEqual(checkSong(checked.song), checked);
});

test("a tuning is six notes, thickest string first", () => {
  const tuning = (raw: string) => {
    const checked = checkSong({ ...good, tuning: raw });
    return "error" in checked ? checked.error : checked.song.tuning;
  };
  assert.equal(tuning("D  G C F A D"), "D G C F A D");
  assert.equal(tuning(" d a d g a d "), "D A D G A D");
  assert.equal(tuning("eb ab Db GB bb e♭"), "Eb Ab Db Gb Bb Eb");
  assert.equal(tuning(""), "E A D G B E");
  for (const wrong of ["D G C F A", "D G C F A D G", "H A D G B E", "DADGAD", "Drop D"]) assert.match(tuning(wrong), /six notes/, wrong);
});

test("each rule has its own message", () => {
  const cases: [Partial<SongInput>, RegExp][] = [
    [{ title: " " }, /title/], [{ body: " \n" }, /no text/], [{ original_key: "H" }, /Choose the key/],
    [{ capo: 12 }, /capo/], [{ capo: 1.5 }, /capo/], [{ capo: NaN }, /capo/], [{ tempo_bpm: 19 }, /tempo/], [{ tempo_bpm: NaN }, /tempo/],
    [{ source_url: "javascript:alert(1)" }, /https/], [{ copyright_status: "mine" }, /copyright/],
    [{ youtube_url: "https://youtube.com.evil.example/x" }, /YouTube/], [{ youtube_url: "http://youtu.be/x" }, /YouTube/], [{ style: "x".repeat(201) }, /200/],
  ];
  for (const [change, message] of cases) {
    const checked = checkSong({ ...good, ...change });
    assert.match("error" in checked ? checked.error : "accepted", message);
  }
});

test("play settings are kept while the stored song still fits them", () => {
  const stored = { original_key: "G", capo: 3, tempo_bpm: 90 };
  const play = { play_transpose: 2, play_capo: 1, play_simplify: true, play_tempo: 70 };
  const fit = (now: object, withKey: boolean) => fitPlay(play, stored, { ...stored, ...now }, withKey);
  assert.deepEqual(fit({}, true), play);
  assert.deepEqual(fit({ capo: 0 }, false), { ...play, play_transpose: 0, play_capo: 0 });
  assert.deepEqual(fit({ original_key: "A" }, false), play);
  assert.deepEqual(fit({ original_key: "A" }, true), { ...play, play_transpose: 0, play_capo: 3 });
  assert.deepEqual(fit({ tempo_bpm: null }, true), { ...play, play_tempo: null });
  assert.deepEqual(fit({ original_key: "D", capo: 0, tempo_bpm: 60 }, true), { play_transpose: 0, play_capo: 0, play_simplify: true, play_tempo: null });
});

test("a list needs a name and has room for a note", () => {
  assert.deepEqual(checkList({ name: "  Lesson 1 ", note: " Slow\r\nthen fast " }), { list: { name: "Lesson 1", note: "Slow\nthen fast" } });
  const problem = (name: string, note = "") => {
    const checked = checkList({ name, note });
    return "error" in checked ? checked.error : "accepted";
  };
  assert.match(problem(" "), /name/);
  assert.equal(problem("a".repeat(100), "b".repeat(2000)), "accepted");
  assert.match(problem("a".repeat(101)), /100/);
  assert.match(problem("a", "b".repeat(2001)), /2,000/);
});

test("a song is heard at its own link, or looked for on YouTube", () => {
  for (const youtube_url of ["https://www.youtube.com/watch?v=a", "https://youtu.be/a", "https://m.youtube.com/watch?v=a", "https://music.youtube.com/watch?v=a"]) {
    assert.ok("song" in checkSong({ ...good, youtube_url }), youtube_url);
    assert.equal(listenUrl({ title: "One", artist: null, youtube_url }), youtube_url);
  }
  const search = (title: string, artist: string | null) => new URL(listenUrl({ title, artist, youtube_url: null })).searchParams.get("search_query");
  assert.equal(search("Yours & Mine", "Μάρκος"), "Yours & Mine Μάρκος");
  assert.equal(search("Greensleeves", "Traditional"), "Greensleeves");
  assert.equal(search("One", null), "One");
});

test("a song is searched by title and artist, and by title alone without a real one", () => {
  assert.deepEqual(searchWords(" Yours & Mine ", " Μάρκος "), ["Yours & Mine", "Μάρκος"]);
  for (const artist of ["Traditional", " Traditional ", "", " ", null]) assert.deepEqual(searchWords("One", artist), ["One"]);
  assert.deepEqual(searchWords(" ", "Μάρκος"), ["Μάρκος"]);

  const search = new URL(chordsUrl("Yours & Mine", "Μάρκος"));
  assert.equal(search.origin + search.pathname, "https://www.google.com/search");
  assert.deepEqual([...search.searchParams], [["q", "Yours & Mine Μάρκος chords"]]);
  assert.equal(new URL(chordsUrl("One", "")).searchParams.get("q"), "One chords");
});

test("a capo step moves the sound or the shapes, and stops at the ends of the neck", () => {
  const at = (play_capo: number, play_transpose: number) => ({ play_capo, play_transpose, play_simplify: false, play_tempo: null });
  assert.deepEqual(capoStep(at(0, 0), 1, false), { play_capo: 1 });
  assert.deepEqual(capoStep(at(0, 0), 1, true), { play_capo: 1, play_transpose: 1 });
  assert.deepEqual(capoStep(at(3, 11), 1, true), { play_capo: 4, play_transpose: 0 });
  assert.deepEqual(capoStep(at(3, 0), -1, true), { play_capo: 2, play_transpose: 11 });
  const wrap = (n: number) => ((n % 12) + 12) % 12;
  for (const keep of [true, false]) {
    assert.equal(capoStep(at(11, 5), 1, keep), null);
    assert.equal(capoStep(at(0, 5), -1, keep), null);
    for (let capo = 0; capo < 11; capo++) for (let steps = 0; steps < 12; steps++) {
      const was = at(capo, steps);
      const now = { ...was, ...capoStep(was, 1, keep) };
      assert.equal(wrap(shapeShift({ capo: 2, ...now }) - shapeShift({ capo: 2, ...was })), keep ? 0 : 11);
    }
  }
});
