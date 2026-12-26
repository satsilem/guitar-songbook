import { expect, test, type Page } from "@playwright/test";
import { makeList, meanwhile, songId, sql } from "./db.ts";

const SONGS = ["Danny Boy", "Silent Night", "Greensleeves"];
const titles = (page: Page) => page.getByRole("list").filter({ has: page.getByRole("button", { name: /^Move/ }) }).getByRole("link").locator("> span:first-child").allTextContents();
const stored = async (list: string) =>
  (await sql("SELECT title FROM list_songs e JOIN songs s ON s.id = e.song_id WHERE list_id = $1 ORDER BY position", [list])).map((row) => row.title);
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.afterEach(async () => {
  await sql("TRUNCATE lists CASCADE");
});

test("a list is made, filled, renamed and deleted, and its songs stay", async ({ page }, info) => {
  const songs = await sql("SELECT md5(songs::text) AS hash FROM songs ORDER BY id");
  await page.goto("/songs");
  await page.getByRole("link", { name: "Lists" }).click();
  await expect(page.getByText("No lists yet.")).toBeVisible();
  await page.getByLabel("Name of a new list").fill("Lesson 1");
  await page.getByRole("button", { name: "Add list" }).click();
  await expect(page.getByRole("heading", { name: "Lesson 1" })).toBeVisible();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);

  await page.getByRole("button", { name: "Add Danny Boy" }).click();
  await expect(page.getByRole("button", { name: "Take Danny Boy out" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Danny Boy" })).toHaveCount(0);
  await page.getByRole("searchbox").fill("night");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("button", { name: /^Add / })).toHaveCount(1);
  await page.getByRole("button", { name: "Add Silent Night" }).click();
  await expect.poll(() => titles(page)).toEqual(["Danny Boy", "Silent Night"]);

  await page.getByText("Name and note").click();
  await page.getByLabel("Name", { exact: true }).fill("Lesson 2");
  await page.getByLabel("Note", { exact: true }).fill("Start slowly.\nΚαι μετά πιο γρήγορα.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson 2" })).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/list-page-${info.project.name}.png`, fullPage: true });
  expect(await noOverflow(page)).toBe(true);

  await page.getByRole("link", { name: "Lists" }).click();
  await expect(page.getByRole("link", { name: /Lesson 2.*2 songs/ })).toBeVisible();
  await page.getByRole("link", { name: /Lesson 2/ }).click();
  await page.getByRole("button", { name: "Take Danny Boy out" }).click();
  await expect.poll(() => titles(page)).toEqual(["Silent Night"]);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete list" }).click();
  await expect(page).toHaveURL(/\/lists$/);
  expect(await sql("SELECT 1 FROM lists UNION ALL SELECT 1 FROM list_songs")).toEqual([]);
  expect(await sql("SELECT md5(songs::text) AS hash FROM songs ORDER BY id")).toEqual(songs);
});

test("the order changes by tap and by keyboard", async ({ page }) => {
  const list = await makeList("Order", SONGS);
  await page.goto(`/lists/${list}`);
  const move = (title: string, way: string) => page.getByRole("button", { name: `Move ${title} ${way}` });
  const size = (await move("Danny Boy", "down").boundingBox())!;
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(48);

  await move("Greensleeves", "up").tap();
  await expect.poll(() => stored(list)).toEqual(["Danny Boy", "Greensleeves", "Silent Night"]);
  // Twice in a row, to the end: the button keeps the focus although its row moves.
  await move("Danny Boy", "down").focus();
  await page.keyboard.press("Enter");
  await expect(move("Danny Boy", "down")).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await titles(page)).toEqual(["Greensleeves", "Silent Night", "Danny Boy"]);
  await expect.poll(() => stored(list)).toEqual(["Greensleeves", "Silent Night", "Danny Boy"]);
  await expect(page.getByText("Danny Boy is now 3 of 3")).toBeAttached();
  await expect(move("Danny Boy", "down")).toBeFocused();
  await expect(move("Danny Boy", "down")).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await page.reload();
  expect(await titles(page)).toEqual(["Greensleeves", "Silent Night", "Danny Boy"]);
});

test("a move over a list that changed meanwhile is refused", async ({ page }) => {
  const list = await makeList("Stale", SONGS);
  await page.goto(`/lists/${list}`);
  await sql("INSERT INTO list_songs SELECT gen_random_uuid(), $1, id, 9, 0, 0, false, NULL FROM songs WHERE title = 'Amazing Grace'", [list]);
  await page.getByRole("button", { name: "Move Danny Boy down" }).click();
  await expect(page.getByText("The list was changed somewhere else.")).toBeVisible();
  expect(await stored(list)).toEqual([...SONGS, "Amazing Grace"]);
  await expect.poll(() => titles(page)).toEqual([...SONGS, "Amazing Grace"]);
  await page.getByRole("button", { name: "Move Danny Boy down" }).click();
  await expect.poll(() => stored(list)).toEqual(["Silent Night", "Danny Boy", "Greensleeves", "Amazing Grace"]);
  await expect(page.getByText("The list was changed somewhere else.")).toBeHidden();
});

test("a move that has to wait for another one is refused, not written over it", async ({ page }) => {
  const list = await makeList("Together", SONGS);
  await page.goto(`/lists/${list}`);
  // The other move holds the list while this one is sent: turned round, and not yet committed.
  await meanwhile("WITH held AS (SELECT id FROM lists WHERE id = $1 FOR UPDATE) UPDATE list_songs SET position = 4 - position FROM held WHERE list_id = held.id", [list], async () => {
    await page.getByRole("button", { name: "Move Danny Boy down" }).click();
    await expect.poll(async () => (await sql("SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()")).length).toBe(1);
  });
  await expect(page.getByText("The list was changed somewhere else.")).toBeVisible();
  expect(await stored(list)).toEqual([...SONGS].reverse());
  await expect.poll(() => titles(page)).toEqual([...SONGS].reverse());
});

test("without a connection nothing typed is lost, and every button says so", async ({ page, context }, info) => {
  const list = await makeList("Offline", SONGS);
  await page.goto(`/lists/${list}`);
  await page.getByText("Name and note").click();
  await page.getByLabel("Note", { exact: true }).fill("A long note");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Not saved.")).toBeVisible();
  await expect(page.getByLabel("Note", { exact: true })).toHaveValue("A long note");
  await page.getByRole("button", { name: "Move Danny Boy down" }).press("Enter");
  await expect(page.getByText("No connection: the order is not saved.")).toBeVisible();
  await expect.poll(() => titles(page)).toEqual(SONGS);
  await expect(page.getByRole("button", { name: "Move Danny Boy down" })).toBeFocused();
  for (const name of ["Take Danny Boy out", "Add Amazing Grace"]) {
    await page.getByRole("button", { name }).click();
    await expect(page.getByText("No connection: the list is not changed.").last()).toBeVisible();
  }
  await page.screenshot({ path: `.tmp/shots/list-offline-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete list" }).click();
  await expect(page.getByText("Not deleted.")).toBeVisible();
  await page.getByRole("button", { name: "Keep it" }).click();
  await context.setOffline(false);
  expect(await stored(list)).toEqual(SONGS);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Take Danny Boy out" }).click();
  await expect.poll(() => stored(list)).toEqual(SONGS.slice(1));
});

test("a new entry is played as the song is, and deleting a song says how many lists lose it", async ({ page }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, capo, play_transpose, play_capo, play_simplify, play_tempo)
     VALUES ('Short', '[G]One', 'G', 2, 3, 1, true, 66) RETURNING id`,
  );
  const [one, two] = [await makeList("One", []), await makeList("Two", ["Short"])];
  await page.goto(`/lists/${one}?q=short`);
  await page.getByRole("button", { name: "Add Short" }).click();
  await expect(page.getByRole("link", { name: /Short Key C/ })).toBeVisible();
  const play = "play_transpose, play_capo, play_simplify, play_tempo";
  expect(await sql(`SELECT ${play} FROM list_songs WHERE list_id = $1`, [one])).toEqual(await sql(`SELECT ${play} FROM songs WHERE id = $1`, [id]));

  await page.goto(`/songs/${id}/edit`);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("also from 2 lists")).toBeVisible();
  await page.getByRole("button", { name: "Delete song" }).click();
  await expect(page).toHaveURL(/\/songs$/);
  expect([...(await stored(one)), ...(await stored(two))]).toEqual([]);
  expect(await sql("SELECT 1 FROM lists")).toHaveLength(2);
});

test("a wrong name is refused and nothing typed is lost; an unknown list is a 404", async ({ page }) => {
  await page.goto("/lists");
  await page.getByLabel("Name of a new list").fill("   ");
  await page.getByRole("button", { name: "Add list" }).click();
  await expect(page.getByText("Give the list a name.")).toBeVisible();
  expect(await sql("SELECT 1 FROM lists")).toEqual([]);
  await page.goto(`/lists/${await makeList("Kept", [])}`);
  await page.getByText("Name and note").click();
  await page.getByLabel("Name", { exact: true }).fill("   ");
  await page.getByLabel("Note", { exact: true }).fill("Typed for a while");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Give the list a name.")).toBeVisible();
  await expect(page.getByLabel("Note", { exact: true })).toHaveValue("Typed for a while");
  expect(await sql("SELECT name, note FROM lists")).toEqual([{ name: "Kept", note: "" }]);
  expect((await page.goto("/lists/nope"))?.status()).toBe(404);
  expect((await page.goto("/lists/00000000-0000-4000-8000-000000000000"))?.status()).toBe(404);
});

const PLAY = "play_transpose, play_capo, play_simplify, play_tempo";
const entry = async (list: string, title: string) =>
  (await sql(`SELECT ${PLAY.replace(/play/g, "e.play")} FROM list_songs e JOIN songs s ON s.id = song_id WHERE list_id = $1 AND title = $2`, [list, title]))[0];
const solo = async (title: string) => (await sql(`SELECT ${PLAY}, md5(body) AS body, original_key, capo, tempo_bpm FROM songs WHERE title = $1`, [title]))[0];
const heading = (page: Page, name: string) => expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
const next = (page: Page) => page.getByRole("navigation", { name: "List" }).getByRole("link", { name: /^Next/ });
const previous = (page: Page) => page.getByRole("navigation", { name: "List" }).getByRole("link", { name: /^Previous/ });

test("a list plays on from song to song, and Back returns to it", async ({ page }, info) => {
  const list = await makeList("Evening", SONGS);
  await page.goto(`/lists/${list}`);
  await page.getByRole("link", { name: /Danny Boy/ }).click();
  await heading(page, "Danny Boy");
  await expect(page.getByText("1 of 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();
  await page.screenshot({ path: `.tmp/shots/list-play-${info.project.name}.png` });
  await next(page).click();
  await heading(page, "Silent Night");
  await page.reload();
  await expect(page.getByText("2 of 3")).toBeVisible();
  await page.getByRole("link", { name: "Next: Greensleeves" }).last().click(); // after the last line
  await heading(page, "Greensleeves");
  await expect(next(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/lists/${list}$`));
  await expect.poll(() => titles(page)).toEqual(SONGS);
});

test("each list and the song alone keep their own key, capo, easier chords and tempo", async ({ page }) => {
  const [one, two] = [await makeList("One", SONGS), await makeList("Two", SONGS)];
  const id = await songId("Danny Boy");
  const [before, other] = [await solo("Danny Boy"), await entry(two, "Danny Boy")];
  await page.goto(`/lists/${one}/songs/${id}`);
  await page.getByRole("button", { name: "Key up" }).click();
  await page.getByRole("button", { name: "Capo up" }).click();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("switch", { name: "Easier chords" }).click();
  await page.getByRole("button", { name: "Faster beat" }).click();
  const changed = { play_transpose: 1, play_capo: 1, play_simplify: true, play_tempo: before.tempo_bpm + 5 };
  await expect.poll(() => entry(one, "Danny Boy")).toEqual(changed);
  expect(await solo("Danny Boy")).toEqual(before);
  expect(await entry(two, "Danny Boy")).toEqual(other);
  await page.goto(`/lists/${one}`);
  await expect(page.getByRole("link", { name: /Danny Boy Key Db/ })).toBeVisible();

  await page.goto(`/songs/${id}`);
  await page.getByRole("button", { name: "Key down" }).click();
  await expect.poll(async () => (await solo("Danny Boy")).play_transpose).toBe(11);
  expect(await entry(one, "Danny Boy")).toEqual(changed);
  expect(await entry(two, "Danny Boy")).toEqual(other);
  await sql("UPDATE songs SET play_transpose = 0 WHERE id = $1", [id]);
});

test("a change made without a connection goes to its own song on the way to the next", async ({ page, context }) => {
  const list = await makeList("Offline", SONGS);
  const untouched = await entry(list, "Silent Night");
  await page.goto(`/lists/${list}/songs/${await songId("Danny Boy")}`);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Key up" }).click();
  await expect(page.getByText("No connection")).toBeVisible();
  expect((await entry(list, "Danny Boy")).play_transpose).toBe(0);
  await context.setOffline(false);
  await next(page).click();
  await heading(page, "Silent Night");
  await expect.poll(async () => (await entry(list, "Danny Boy")).play_transpose).toBe(1);
  expect(await entry(list, "Silent Night")).toEqual(untouched);
  await expect(page.getByText("No connection")).toBeHidden();
});

test("the next song starts at its top, still, and with the bar as it was", async ({ page }) => {
  const long = Array.from({ length: 70 }, (_, i) => `[G]Line ${i} of a [C]long song`).join("\n");
  for (const title of ["Long A", "Long B"]) await sql("INSERT INTO songs (title, body, original_key, play_capo) VALUES ($1, $2, 'G', 0)", [title, long]);
  const list = await makeList("Long ones", ["Long A", "Long B"]);
  const at = () => page.evaluate(() => [window.scrollY, document.querySelector("main")!.scrollLeft]);
  await page.goto(`/lists/${list}/songs/${await songId("Long A")}`);
  await page.getByRole("button", { name: "Beat", exact: true }).click();
  await page.getByRole("button", { name: "Scroll faster" }).click();
  await page.locator(".song-text", { hasText: /\S/ }).nth(3).tap();
  await page.evaluate(() => {
    window.scrollTo(0, 1200);
    document.querySelector("main")!.scrollTo({ left: document.querySelector("main")!.clientWidth, behavior: "instant" });
  });
  expect(Math.max(...(await at()))).toBeGreaterThan(300);
  await page.getByRole("group", { name: "Hidden controls" }).getByRole("link", { name: "Next" }).click();
  await heading(page, "Long B");
  await expect.poll(at).toEqual([0, 0]);
  await expect(page.getByTestId("beat")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Auto-scroll" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("group", { name: "Play controls" })).toHaveCount(0);
  await page.goto(`/songs/${await songId("Long A")}`);
  await expect(page.getByRole("group", { name: "Play controls" })).toBeVisible();
  await sql("DELETE FROM songs WHERE title LIKE 'Long _'");
});

test("a song left and come back to is in the key it was left in", async ({ page }) => {
  const list = await makeList("There and back", SONGS);
  await page.goto(`/lists/${list}/songs/${await songId("Danny Boy")}`);
  await next(page).click();
  await heading(page, "Silent Night");
  await page.getByRole("button", { name: "Key up" }).click();
  await previous(page).click();
  await heading(page, "Danny Boy");
  await expect(page.getByText("Sounds in C, no capo, C shapes")).toBeVisible();
  await next(page).click();
  await heading(page, "Silent Night");
  await expect(page.getByText("Sounds in B, capo 3, Ab shapes")).toBeVisible();
});

test("long names leave Previous and Next on the screen", async ({ page }, info) => {
  const name = (letter: string) => `${letter}${"λέξη wordword ".repeat(8)}`.slice(0, 80).trim();
  for (const letter of ["A", "B", "C"]) await sql("INSERT INTO songs (title, body, original_key, play_capo) VALUES ($1, '[G]One', 'G', 0)", [name(letter)]);
  const list = await makeList("A long name for a list of songs we play on Friday evenings", ["A", "B", "C"].map(name));
  await page.goto(`/lists/${list}/songs/${await songId(name("B"))}`);
  const { width } = page.viewportSize()!;
  const links = page.getByRole("navigation", { name: "List" }).locator("a");
  const boxes = await links.evaluateAll((all) => all.map((e) => { const { top, left, right, width, height } = e.getBoundingClientRect(); return { top, left, right, width, height }; }));
  expect(boxes).toHaveLength(4);
  for (const box of boxes) {
    expect(box.top).toBe(boxes[0].top);
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
    expect(box.right).toBeLessThanOrEqual(width);
  }
  expect(await noOverflow(page)).toBe(true);
  await page.screenshot({ path: `.tmp/shots/list-long-${info.project.name}.png` });

  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Hide controls" }).click();
  const hidden = page.getByRole("group", { name: "Hidden controls" }).locator("a, button");
  await expect(hidden).toHaveCount(3);
  for (const button of await hidden.all()) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  await sql("DELETE FROM songs WHERE title = ANY($1)", [["A", "B", "C"].map(name)]);
});

test("Edit from a list returns to it, and a new capo starts the song again in every list", async ({ page }) => {
  await sql("INSERT INTO songs (title, body, original_key, play_capo, tempo_bpm) VALUES ('Edited', '[G]One', 'G', 0, 90)");
  const id = await songId("Edited");
  const lists = [await makeList("One", ["Edited", "Danny Boy"]), await makeList("Two", ["Edited"])];
  await sql("UPDATE list_songs SET play_transpose = 2, play_capo = 1, play_simplify = true, play_tempo = 70 WHERE song_id = $1", [id]);
  const inList = `/lists/${lists[0]}/songs/${id}`;
  await page.goto(inList);
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(new RegExp(`${inList}$`));

  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Lesson notes").fill("Only a note");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page).toHaveURL(new RegExp(`${inList}$`));
  for (const list of lists) expect(await entry(list, "Edited")).toEqual({ play_transpose: 2, play_capo: 1, play_simplify: true, play_tempo: 70 });

  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Capo for these chords").fill("3");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByText("Sounds in Bb, capo 3, G shapes")).toBeVisible();
  for (const list of lists) expect(await entry(list, "Edited")).toEqual({ play_transpose: 0, play_capo: 3, play_simplify: true, play_tempo: 70 });

  // The address holds only the id of a list that has the song; anything else is the song alone.
  for (const wrong of ["//example.test", "https://example.test", "00000000-0000-4000-8000-000000000000"]) {
    await page.goto(`/songs/${id}/edit?list=${encodeURIComponent(wrong)}`);
    await expect(page.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", `/songs/${id}`);
    await page.getByRole("button", { name: "Save song" }).click();
    await expect(page).toHaveURL(new RegExp(`^http://localhost:\\d+/songs/${id}$`));
  }

  await page.goto(`/songs/${id}/edit?list=${lists[0]}`);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete song" }).click();
  await expect(page).toHaveURL(new RegExp(`/lists/${lists[0]}$`));
  await expect.poll(() => titles(page)).toEqual(["Danny Boy"]);
});

test("Lists in More puts the song in a list and takes it out", async ({ page }, info) => {
  const lists = [await makeList("Fridays", SONGS), await makeList("Lesson 3", ["Silent Night"])];
  await page.goto(`/lists/${lists[0]}/songs/${await songId("Danny Boy")}`);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Choose lists" }).click();
  const choice = (name: string) => page.getByRole("dialog", { name: "Lists" }).getByRole("switch", { name });
  await expect(choice("Fridays")).toBeDisabled();
  await expect(choice("Fridays")).toHaveAttribute("aria-checked", "true");
  await expect(choice("Lesson 3")).toHaveAttribute("aria-checked", "false");
  await page.screenshot({ path: `.tmp/shots/lists-sheet-${info.project.name}.png` });
  await choice("Lesson 3").click();
  await expect.poll(() => stored(lists[1])).toEqual(["Silent Night", "Danny Boy"]);
  await expect(choice("Lesson 3")).toHaveAttribute("aria-checked", "true");
  await choice("Lesson 3").click();
  await expect.poll(() => stored(lists[1])).toEqual(["Silent Night"]);
  expect(await stored(lists[0])).toEqual(SONGS);
  await page.context().setOffline(true);
  await choice("Lesson 3").click();
  await expect(page.getByText("No connection: the last change is not saved.")).toBeVisible();
  await expect(choice("Lesson 3")).toHaveAttribute("aria-checked", "false");
  await page.context().setOffline(false);

  // Closing the sheet leaves More open under it.
  await page.getByRole("dialog", { name: "Lists" }).getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog", { name: "Lists" })).toBeHidden();
  await expect(page.getByRole("dialog", { name: "More" })).toBeVisible();
});

test("a song read before its last change was saved shows the change when it arrives", async ({ page }) => {
  const list = await makeList("Slow", SONGS);
  await page.goto(`/lists/${list}/songs/${await songId("Danny Boy")}`);
  // The save waits for this transaction, the pages do not: Previous reads the song with its old key.
  await meanwhile("SELECT 1 FROM list_songs WHERE list_id = $1 FOR UPDATE", [list], async () => {
    await page.getByRole("button", { name: "Key up" }).click();
    await page.goto(`/lists/${list}/songs/${await songId("Danny Boy")}`);
    await expect(page.getByText("Sounds in C, no capo")).toBeVisible();
  });
  await expect.poll(async () => (await entry(list, "Danny Boy")).play_transpose).toBe(1);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Choose lists" }).click();
  await makeList("Other", []);
  await page.getByRole("dialog", { name: "Lists" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Choose lists" }).click();
  await page.getByRole("switch", { name: "Other" }).click(); // refreshes the page
  await expect(page.getByText("Sounds in Db, no capo")).toBeAttached();
});
