import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";
import { SONG_COLUMNS, type Backup } from "../src/lib/backup.ts";

type File = Backup & { version: number };

async function exported(page: Page): Promise<File> {
  const response = await page.request.get("/songs/export");
  expect(response.status()).toBe(200);
  return response.json();
}
const rows = async () => (await sql("SELECT md5(songs::text) AS hash FROM songs ORDER BY id")).map(({ hash }) => hash);
const row = async (id: string) => (await sql("SELECT * FROM songs WHERE id = $1", [id]))[0];
const count = async () => Number((await sql("SELECT count(*) FROM songs"))[0].count);

async function choose(page: Page, file: File | string) {
  await page.goto("/songs/import");
  const buffer = Buffer.from(typeof file === "string" ? file : JSON.stringify(file));
  await page.getByLabel("Export file").setInputFiles({ name: "songs.json", mimeType: "application/json", buffer });
}
const confirm = (page: Page) => page.getByRole("button", { name: "Import", exact: true }).click();

test("export holds every column", async ({ page }, info) => {
  await page.goto("/songs");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export" }).click();
  expect((await download).suggestedFilename()).toMatch(/^guitar-songs-\d{4}-\d\d-\d\d\.json$/);

  const response = await page.request.get("/songs/export");
  expect(response.headers()["cache-control"]).toBe("no-store");
  const file: File = await response.json();
  expect(file.version).toBe(1);
  expect(file.songs).toHaveLength(await count());
  const columns = await sql("SELECT column_name FROM information_schema.columns WHERE table_name = 'songs'");
  for (const song of file.songs) {
    expect(Object.keys(song).sort()).toEqual([...SONG_COLUMNS].sort());
    expect(song.updated_at).toMatch(/\.\d{6}Z$/);
  }
  // A column added to the table and forgotten in the export would be lost in every backup.
  expect(columns.map((column) => column.column_name).sort()).toEqual([...SONG_COLUMNS].sort());
  const others = await sql("SELECT table_name || '.' || column_name AS name FROM information_schema.columns WHERE table_name IN ('lists', 'list_songs') ORDER BY 1");
  // In the file a list holds its entries in their order, so their own id, list and position are not in it.
  expect(others.map(({ name }) => name)).toEqual([
    "list_songs.id", "list_songs.list_id", "list_songs.play_capo", "list_songs.play_simplify", "list_songs.play_tempo",
    "list_songs.play_transpose", "list_songs.position", "list_songs.song_id",
    "lists.created_at", "lists.id", "lists.name", "lists.note", "lists.updated_at",
  ]);
  writeFileSync(`.tmp/export-${info.project.name}.json`, JSON.stringify(file, null, 1));
});

test("export, empty the library, import, export: the same songs", async ({ page }) => {
  const id = await songId("Danny Boy");
  await sql("UPDATE songs SET play_transpose = 3, play_capo = 2, notes = E'Two\\nlines, \"quoted\", ελληνικά', tags = '{a,\"b c\"}' WHERE id = $1", [id]);
  const file = await exported(page);
  const before = await rows();
  await sql("TRUNCATE songs, lists CASCADE");
  await choose(page, file);
  await expect(page.getByText(`${file.songs.length} new, will be added`)).toBeVisible();
  expect(await count()).toBe(0);
  await confirm(page);
  await expect(page.getByText(`Done: ${file.songs.length} added, 0 replaced`)).toBeVisible();
  expect((await exported(page)).songs).toEqual(file.songs);
  expect(await rows()).toEqual(before);

  await choose(page, file);
  await expect(page.getByText(`${file.songs.length} already here`)).toBeVisible();
  await confirm(page);
  await expect(page.getByText(`Done: 0 added, 0 replaced, ${file.songs.length} left`)).toBeVisible();
  expect(await rows()).toEqual(before);
  await sql("UPDATE songs SET play_transpose = 0, play_capo = 0, notes = '', tags = '{}' WHERE id = $1", [id]);
});

test("a song that differs changes only by choice", async ({ page }, info) => {
  const id = await songId("Danny Boy");
  const original = await row(id);
  const file = await exported(page);
  const inFile = file.songs.find((song) => song.id === id)!;
  // Another library's export: same title, another id, other notes and another way of playing.
  const starred_at = "2026-12-26T10:00:00.123456Z";
  Object.assign(inFile, { id: "11111111-1111-4111-8111-111111111111", notes: "From the file", play_capo: 5, starred_at });

  await choose(page, file);
  await expect(page.getByText("1 different from yours")).toBeVisible();
  await expect(page.getByText("keep it for yourself")).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/import-${info.project.name}.png` });
  await confirm(page);
  await expect(page.getByText("Done: 0 added, 0 replaced")).toBeVisible();
  expect(await row(id)).toEqual(original);

  await choose(page, file);
  await page.getByLabel("Danny Boy").selectOption({ label: "Add as a copy" });
  await confirm(page);
  await expect(page.getByText("Done: 1 added, 0 replaced")).toBeVisible();
  expect(await row(id)).toEqual(original);
  const copies = await sql("DELETE FROM songs WHERE notes = 'From the file' RETURNING id, starred_at IS NOT NULL AS starred");
  expect(copies).toHaveLength(1);
  expect(copies[0].starred).toBe(true);
  expect([id, inFile.id]).not.toContain(copies[0].id);

  await choose(page, file);
  await page.getByLabel("Danny Boy").selectOption({ label: "Replace with the file's" });
  await confirm(page);
  await expect(page.getByText("Done: 0 added, 1 replaced")).toBeVisible();
  expect(await row(id)).toMatchObject({ notes: "From the file", play_capo: 5, title: "Danny Boy", starred_at: null });

  // The other way round: a file without the star leaves the one here.
  await sql("UPDATE songs SET starred_at = now() WHERE id = $1", [id]);
  const { starred_at: mine } = await row(id);
  Object.assign(inFile, { notes: "From the file again", starred_at: null });
  await choose(page, file);
  await page.getByLabel("Danny Boy").selectOption({ label: "Replace with the file's" });
  await confirm(page);
  await expect(page.getByText("Done: 0 added, 1 replaced")).toBeVisible();
  expect(await row(id)).toMatchObject({ notes: "From the file again", starred_at: mine });
  await sql("UPDATE songs SET starred_at = NULL WHERE id = $1", [id]);
  expect(await sql("SELECT 1 FROM songs WHERE id = $1", [inFile.id])).toEqual([]);
  await sql("UPDATE songs SET notes = '', play_capo = 0 WHERE id = $1", [id]);
});

test("Replace all chooses it for every song that differs, and each can still be changed", async ({ page }, info) => {
  const titles = ["Danny Boy", "Greensleeves", "Silent Night"];
  const file = await exported(page);
  const all = page.getByRole("button", { name: "Replace all with the file's" });
  const change = (title: string) => Object.assign(file.songs.find((song) => song.title === title)!, { notes: "From the file" });
  const chosen = () => page.locator("select option:checked").allTextContents();

  change(titles[0]);
  await choose(page, file);
  await expect(page.getByText("1 different from yours")).toBeVisible();
  await expect(all).toHaveCount(0); // one song needs no button

  titles.slice(1).forEach(change);
  await choose(page, file);
  await expect(page.getByText("3 different from yours")).toBeVisible();
  expect(await chosen()).toEqual(Array(3).fill("Keep mine"));
  await all.click();
  expect(await chosen()).toEqual(Array(3).fill("Replace with the file's"));
  await page.screenshot({ path: `.tmp/shots/import-all-${info.project.name}.png` });
  await page.getByLabel("Greensleeves").selectOption({ label: "Keep mine" });
  await confirm(page);
  await expect(page.getByText("Done: 0 added, 2 replaced")).toBeVisible();
  const notes = await sql("SELECT title FROM songs WHERE notes = 'From the file' ORDER BY title");
  expect(notes.map(({ title }) => title)).toEqual(["Danny Boy", "Silent Night"]);
  await sql("UPDATE songs SET notes = '' WHERE notes = 'From the file'");
});

test("a song edited after the preview is not touched", async ({ page }) => {
  const id = await songId("Greensleeves");
  await choose(page, await exported(page));
  await expect(page.getByText("0 different from yours")).toBeVisible();
  await sql("UPDATE songs SET notes = 'Written meanwhile' WHERE id = $1", [id]);
  await confirm(page);
  await expect(page.getByText("0 replaced")).toBeVisible();
  expect((await row(id)).notes).toBe("Written meanwhile");
  await sql("UPDATE songs SET notes = '' WHERE id = $1", [id]);
});

test("an import that fails half way leaves nothing behind", async ({ page }) => {
  const file = await exported(page);
  const id = (n: number) => `22222222-2222-4222-8222-22222222222${n}`;
  file.songs.push({ ...file.songs[0], id: id(1), title: "Fine" }, { ...file.songs[0], id: id(2), title: "Boom" });
  const before = await rows();
  await sql(`CREATE FUNCTION boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`);
  await sql("CREATE TRIGGER boom BEFORE INSERT ON songs FOR EACH ROW WHEN (NEW.title = 'Boom') EXECUTE FUNCTION boom()");
  try {
    await choose(page, file);
    await confirm(page);
    await expect(page.getByText("The import failed and nothing was changed.")).toBeVisible();
    expect(await rows()).toEqual(before);
  } finally {
    await sql("DROP FUNCTION boom CASCADE");
  }
});

test("a wrong file is refused and named; the largest allowed one is read", async ({ page }) => {
  const file = await exported(page);
  await choose(page, { ...file, songs: file.songs.map((song, i) => (i === 2 ? { ...song, capo: 99 } : song)) });
  await expect(page.getByText(/^Song 3, ".*": The capo is a fret from 0 to 11\. Nothing was imported\.$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Import", exact: true })).toHaveCount(0);

  const limit = 3.5 * 1024 * 1024;
  const many = Array.from({ length: 2000 }, (_, i) => ({
    ...file.songs[0], id: `33333333-3333-4333-8333-${String(i).padStart(12, "0")}`, title: `Many ${i}`, body: `[G]${"λόγια ".repeat(95)}`,
  }));
  const big = JSON.stringify({ version: 1, songs: many });
  const size = Buffer.byteLength(big);
  expect(size).toBeLessThan(limit);
  await choose(page, big + " ".repeat(limit - size)); // exactly 3.5 MB
  await expect(page.getByText("2000 new, will be added")).toBeVisible({ timeout: 15_000 });
  await choose(page, big + " ".repeat(limit - size + 1));
  await expect(page.getByText("The file is larger than 3.5 MB.")).toBeVisible();
});

test("Replace changes only the song the preview showed", async ({ page }) => {
  const twin = (notes: string) =>
    sql(`INSERT INTO songs (title, body, original_key, play_capo, notes) VALUES ('Twin', '[G]One', 'G', 0, $1) RETURNING id`, [notes]);
  await twin("first");
  await twin("second");
  const notes = async () => (await sql("SELECT notes FROM songs WHERE title = 'Twin' ORDER BY id")).map((song) => song.notes);
  const file = await exported(page);
  const [first, second] = file.songs.filter((song) => song.title === "Twin");
  file.songs = [{ ...first, id: "55555555-5555-4555-8555-555555555555", notes: "From the file" }];
  const pick = async () => {
    await choose(page, file);
    await page.getByLabel("Twin").selectOption({ label: "Replace with the file's" });
  };

  // The song the preview showed is deleted meanwhile: the other one is not written over.
  await pick();
  await sql("DELETE FROM songs WHERE id = $1", [first.id]);
  await confirm(page);
  await expect(page.getByText("Done: 0 added, 0 replaced, 1 left")).toBeVisible();
  expect(await notes()).toEqual([second.notes]);

  await pick();
  await confirm(page);
  await expect(page.getByText("Done: 0 added, 1 replaced")).toBeVisible();
  expect(await notes()).toEqual(["From the file"]);
  await sql("DELETE FROM songs WHERE title = 'Twin'");
});

test.describe("with lists", () => {
  const entries = (list: string) => sql("SELECT song_id, position, play_transpose, play_capo, play_simplify, play_tempo FROM list_songs WHERE list_id = $1 ORDER BY position", [list]);
  test.afterEach(async () => {
    await sql("TRUNCATE lists CASCADE");
    await sql("DELETE FROM songs WHERE title IN ('Mine', 'Boom')");
  });

  test("export, empty the library, import, export: the same lists", async ({ page }) => {
    const first = await makeList("Παρασκευή", ["Silent Night", "Danny Boy"], "Two\nlines");
    await makeList("Empty", []);
    await sql("UPDATE list_songs SET play_transpose = 5, play_capo = 2, play_simplify = true, play_tempo = 61 WHERE position = 1");
    await sql("UPDATE list_songs SET position = 9 WHERE position = 1");
    const file = await exported(page);
    expect(file.lists.map((list) => [list.name, list.songs.length])).toEqual([["Empty", 0], ["Παρασκευή", 2]]);
    await sql("TRUNCATE songs, lists CASCADE");
    await choose(page, file);
    await expect(page.getByText("2 lists in this file")).toBeVisible();
    await confirm(page);
    await expect(page.getByText("Lists: 2 added, 0 replaced, 0 left")).toBeVisible();
    const again = await exported(page);
    expect(again).toEqual(file);
    expect((await entries(first)).map(({ play_transpose }) => play_transpose)).toEqual([0, 5]);

    await choose(page, file);
    await expect(page.getByRole("region", { name: "lists" }).getByText("2 already here")).toBeVisible();
    await confirm(page);
    await expect(page.getByText("Lists: 0 added, 0 replaced, 2 left")).toBeVisible();
    expect(await exported(page)).toEqual(file);
  });

  test("a list that differs changes only by choice", async ({ page }, info) => {
    const id = await makeList("Lesson", ["Silent Night", "Danny Boy"]);
    const file = await exported(page);
    file.lists[0].songs.reverse()[0].play_transpose = 4;
    const before = await entries(id);
    await choose(page, file);
    await expect(page.getByRole("region", { name: "lists" }).getByText("1 different from yours")).toBeVisible();
    await page.screenshot({ path: `.tmp/shots/import-lists-${info.project.name}.png` });
    await confirm(page);
    await expect(page.getByText("Lists: 0 added, 0 replaced, 1 left")).toBeVisible();
    expect(await entries(id)).toEqual(before);

    await choose(page, file);
    await page.getByLabel("Lesson", { exact: true }).selectOption({ label: "Add as a copy" });
    await confirm(page);
    await expect(page.getByText("Lists: 1 added, 0 replaced")).toBeVisible();
    expect(await entries(id)).toEqual(before);
    expect(await sql("SELECT 1 FROM lists WHERE name = 'Lesson'")).toHaveLength(2);
    await sql("DELETE FROM lists WHERE id <> $1", [id]);

    await choose(page, file);
    await page.getByLabel("Lesson", { exact: true }).selectOption({ label: "Replace with the file's" });
    await confirm(page);
    await expect(page.getByText("Lists: 0 added, 1 replaced")).toBeVisible();
    expect((await entries(id)).map(({ song_id, play_transpose }) => [song_id, play_transpose])).toEqual([[await songId("Danny Boy"), 4], [await songId("Silent Night"), 0]]);
  });

  test("replacing a song says and does what it means for the lists here", async ({ page }) => {
    await sql("INSERT INTO songs (title, body, original_key, play_capo, tempo_bpm) VALUES ('Mine', '[G]One', 'G', 0, 90)");
    const [one, two] = [await makeList("One", ["Mine"]), await makeList("Two", ["Mine", "Danny Boy"])];
    const id = await songId("Mine");
    const file = await exported(page);
    const mine = file.songs.find((song) => song.id === id)!;
    Object.assign(mine, { capo: 2, play_capo: 1, play_transpose: 3 });
    file.lists = [];
    await sql("UPDATE list_songs SET play_transpose = 5, play_capo = 4, play_simplify = true, play_tempo = 70 WHERE song_id = $1", [id]);
    await choose(page, file);
    await expect(page.getByText("If you replace it, your settings for it start again in 2 lists.")).toBeVisible();
    await page.getByLabel("Mine", { exact: true }).selectOption({ label: "Replace with the file's" });
    await confirm(page);
    await expect(page.getByText("Done: 0 added, 1 replaced")).toBeVisible();
    expect(await row(id)).toMatchObject({ capo: 2, play_capo: 1, play_transpose: 3 });
    for (const list of [one, two]) expect((await entries(list))[0]).toMatchObject({ song_id: id, play_transpose: 0, play_capo: 2, play_simplify: true, play_tempo: 70 });
  });

  test("a restore over an edited song brings back the key its list had, and never touches a list changed since the preview", async ({ page }) => {
    await sql("INSERT INTO songs (title, body, original_key, capo, play_capo) VALUES ('Mine', '[G]One', 'G', 3, 3)");
    const id = await songId("Mine");
    const list = await makeList("Restored", ["Mine"]);
    await sql("UPDATE list_songs SET play_transpose = 2, play_capo = 1 WHERE list_id = $1", [list]);
    const file = await exported(page);
    await page.goto(`/songs/${id}/edit`);
    await page.getByLabel("Capo for these chords").fill("0");
    await page.getByRole("button", { name: "Save song" }).click();
    await expect(page.getByText("no capo")).toBeVisible();
    expect((await entries(list))[0]).toMatchObject({ play_transpose: 0, play_capo: 0 });
    const pick = async () => {
      await choose(page, file);
      await expect(page.getByText(/Restored: 1 song of it has another key/)).toBeVisible();
      for (const name of ["Mine", "Restored"]) await page.getByLabel(name, { exact: true }).selectOption({ label: "Replace with the file's" });
    };

    await pick();
    const other = await page.context().newPage();
    await other.goto(`/lists/${list}`);
    await other.getByRole("button", { name: "Add Danny Boy" }).click();
    await expect.poll(async () => (await entries(list)).length).toBe(2);
    await confirm(page);
    await expect(page.getByText("Lists: 0 added, 0 replaced, 1 left")).toBeVisible();
    expect(await entries(list)).toHaveLength(2);

    await page.goto("/songs/import");
    await choose(page, file); // the song is the file's by now
    await page.getByLabel("Restored", { exact: true }).selectOption({ label: "Replace with the file's" });
    await confirm(page);
    await expect(page.getByText("Lists: 0 added, 1 replaced")).toBeVisible();
    expect(await entries(list)).toEqual([{ song_id: id, position: 1, play_transpose: 2, play_capo: 1, play_simplify: false, play_tempo: null }]);
  });

  test("a list from the file follows a song that is added as a copy", async ({ page }) => {
    await sql("INSERT INTO songs (title, body, original_key, play_capo) VALUES ('Mine', '[G]One', 'G', 0)");
    const id = await songId("Mine");
    await makeList("New here", ["Mine"]);
    const file = await exported(page);
    await sql("TRUNCATE lists CASCADE");
    Object.assign(file.songs.find((song) => song.id === id)!, { capo: 3, play_capo: 3 });
    Object.assign(file.lists[0].songs[0], { play_transpose: 2, play_capo: 5 });

    await choose(page, file);
    await expect(page.getByText(/New here: 1 song of it has another key/)).toBeVisible();
    await page.getByLabel("Mine", { exact: true }).selectOption({ label: "Add as a copy" });
    await confirm(page);
    await expect(page.getByText("Lists: 1 added")).toBeVisible();
    const [entry] = await entries(file.lists[0].id);
    expect(entry).toMatchObject({ play_transpose: 2, play_capo: 5 });
    expect(entry.song_id).not.toBe(id);
    expect((await row(entry.song_id)).capo).toBe(3);
  });

  test("an import that fails at its lists leaves nothing behind", async ({ page }) => {
    const id = await makeList("Boom", ["Danny Boy"]);
    const file = await exported(page);
    file.songs.push({ ...file.songs[0], id: "66666666-6666-4666-8666-666666666666", title: "Boom" });
    file.lists[0].songs = [];
    const before = [await rows(), await entries(id)];
    await sql(`CREATE FUNCTION boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`);
    await sql("CREATE TRIGGER boom BEFORE INSERT ON lists FOR EACH ROW EXECUTE FUNCTION boom()");
    try {
      await choose(page, file);
      await page.getByLabel("Boom", { exact: true }).selectOption({ label: "Replace with the file's" });
      await confirm(page);
      await expect(page.getByText("The import failed and nothing was changed.")).toBeVisible();
      expect([await rows(), await entries(id)]).toEqual(before);
    } finally {
      await sql("DROP FUNCTION boom CASCADE");
    }
  });
});

test("a file of values fills only what is empty, in songs still to check", async ({ page }, info) => {
  await sql("DELETE FROM songs WHERE title LIKE 'Fill %'");
  const added = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo, play_tempo, tags, style, starred_at) VALUES
       ('Fill one', '[G]One', 'G', 0, 70, '{to-check}', 'Mine', now()), ('Fill two', '[G]One', 'G', 0, NULL, '{to-check}', NULL, NULL), ('Fill three', '[G]One', 'G', 0, NULL, '{}', NULL, NULL)
     RETURNING id, title`,
  );
  const [one, two, three] = added.map(({ id }) => id);
  const before = await Promise.all([one, two, three].map(row));
  const others = async () => (await sql("SELECT md5(songs::text) AS hash FROM songs WHERE title NOT LIKE 'Fill %' ORDER BY id")).map(({ hash }) => hash);
  const untouched = await others();
  const values = { artist: null, time_signature: "3/4", tempo_bpm: 96, style: "Folk waltz" };
  const file = JSON.stringify({
    version: 1,
    fill: [...added.map((song) => ({ ...song, ...values })), { id: "00000000-0000-4000-8000-000000000001", title: "Nowhere", ...values }],
  });
  await choose(page, file);
  await expect(page.getByText("2 to fill in")).toBeVisible();
  await expect(page.getByText("1 already checked, left as they are")).toBeVisible();
  await expect(page.getByText("1 not in your library: Nowhere")).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/fill-${info.project.name}.png` });
  expect(await Promise.all([one, two, three].map(row))).toEqual(before);

  // Typed after the preview, so it is his and it stays.
  await sql("UPDATE songs SET tempo_bpm = 60 WHERE id = $1", [two]);
  await confirm(page);
  await expect(page.getByText("Done: 2 songs filled in, 2 left as they were.")).toBeVisible();
  const [now1, now2, now3] = await Promise.all([one, two, three].map(row));
  expect(now1).toEqual({ ...before[0], time_signature: "3/4", tempo_bpm: 96, updated_at: now1.updated_at });
  expect(now2).toEqual({ ...before[1], time_signature: "3/4", tempo_bpm: 60, style: "Folk waltz", updated_at: now2.updated_at });
  expect(now1.updated_at > before[0].updated_at).toBe(true);
  expect(now3).toEqual(before[2]);

  await choose(page, file);
  await expect(page.getByText("0 to fill in")).toBeVisible();
  await confirm(page);
  await expect(page.getByText("Done: 0 songs filled in, 4 left as they were.")).toBeVisible();
  expect(await Promise.all([one, two, three].map(row))).toEqual([now1, now2, now3]);
  expect(await others()).toEqual(untouched);
  await sql("DELETE FROM songs WHERE title LIKE 'Fill %'");
});
