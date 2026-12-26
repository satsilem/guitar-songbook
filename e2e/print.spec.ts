import { expect, test, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";

const NOTHING = "00000000-0000-4000-8000-000000000000";
const chords = (page: Page) => page.locator(".song-chord").allTextContents();
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const rows = () =>
  sql(`SELECT (SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM songs t) AS songs,
              (SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM lists t) AS lists,
              (SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM list_songs t) AS entries`);

test.beforeAll(async () => {
  await sql("INSERT INTO songs (title, body, original_key, play_capo, notes) VALUES ('Printed', '[G]One [Gm11b5]two [G7]three [Xyz]four', 'G', 0, 'Private song note')");
});
// Another file may have left a song in another key.
test.beforeAll(async () => {
  await sql("UPDATE songs SET play_transpose = 0, play_capo = capo, play_simplify = false, play_tempo = NULL");
});
test.afterEach(async () => {
  await sql("TRUNCATE lists CASCADE");
});
test.afterAll(async () => {
  await sql("DELETE FROM songs WHERE title = 'Printed'");
});

test("the sheet is black on white, without the buttons", async ({ page }, info) => {
  await page.goto(`/songs/${await songId("Danny Boy")}/print`);
  await expect(page.getByText("No capo · key of C · 4/4 · 70 bpm")).toBeVisible();
  await expect(page.getByRole("list", { name: "Chords" }).getByRole("img")).toHaveCount(new Set(await chords(page)).size);
  expect(await noOverflow(page)).toBe(true);
  for (const button of await page.getByRole("navigation").locator("a, button").all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
  await page.screenshot({ path: `.tmp/shots/print-${info.project.name}.png`, fullPage: true });

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation")).toBeHidden();
  const look = (selector: string) => page.locator(selector).first().evaluate((element) => {
    const { color, fontWeight, textDecorationLine } = getComputedStyle(element);
    return { color, fontWeight, textDecorationLine };
  });
  expect(await look(".song-chord")).toEqual({ color: "rgb(0, 0, 0)", fontWeight: "700", textDecorationLine: "none" });
  expect((await look(".song-text")).color).toBe("rgb(0, 0, 0)");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");

  // An easier and an unknown chord are underlined while playing, not on paper.
  await sql("UPDATE songs SET play_simplify = true WHERE title = 'Printed'");
  await page.goto(`/songs/${await songId("Printed")}/print`);
  await expect(page.locator(".song-chord[data-easier]")).toHaveText("G");
  await expect(page.locator(".song-chord[data-unknown]")).toHaveText("Xyz");
  expect(await page.locator(".song-chord").evaluateAll((all) => all.map((chord) => getComputedStyle(chord).textDecorationLine))).toEqual(Array(4).fill("none"));
  await sql("UPDATE songs SET play_simplify = false WHERE title = 'Printed'");
});

test("the print button opens the browser's dialog", async ({ page }) => {
  await page.addInitScript(() => { window.print = () => document.body.setAttribute("data-printed", ""); });
  await page.goto(`/songs/${await songId("Danny Boy")}/print`);
  await page.getByRole("button", { name: "Print or save as PDF" }).click();
  await expect(page.locator("body[data-printed]")).toBeAttached();
});

test("the switches work one by one, and notes stay out until asked for", async ({ page, request }) => {
  const list = await makeList("Lesson", ["Danny Boy", "Printed"], "Private list note");
  await page.goto(`/lists/${list}/print`);
  const html = await (await request.get(`/lists/${list}/print`)).text();
  expect(html).toContain("Printed");
  expect(html).not.toContain("Private");

  await page.getByRole("link", { name: "Notes: off" }).click();
  await expect(page.getByTestId("notes")).toHaveText("Private song note");
  await expect(page.getByTestId("list-note")).toHaveText("Private list note");
  await page.getByRole("link", { name: "Diagrams: on" }).click();
  await expect(page.locator("main svg")).toHaveCount(0);
  await page.getByRole("link", { name: "Columns: 1" }).click();
  await expect(page).toHaveURL(/\?diagrams=0&notes=1&columns=2$/);
  await expect(page.locator("[data-columns='2']")).toHaveCount(2);
  await page.getByRole("link", { name: "Notes: on" }).click();
  await expect(page.getByText("Private")).toHaveCount(0);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`/lists/${list}$`));
});

test("a chord without a stored shape gets no box, and the song still prints", async ({ page }) => {
  await page.goto(`/songs/${await songId("Printed")}/print`);
  expect(await chords(page)).toEqual(["G", "Gm11b5", "G7", "Xyz"]);
  await expect(page.getByRole("list", { name: "Chords" }).getByRole("listitem")).toHaveCount(2);
});

test("what is printed is what was played, in a list as it is played there", async ({ page }) => {
  const id = await songId("Danny Boy");
  const lists = [await makeList("One", ["Danny Boy"]), await makeList("Two", ["Danny Boy"])];
  await page.goto(`/lists/${lists[0]}/songs/${id}`);
  await page.getByRole("button", { name: "Key up" }).click();
  await page.getByRole("button", { name: "Key up" }).click();
  await page.getByRole("button", { name: "Capo up" }).click();
  await page.getByRole("button", { name: "Capo up" }).click();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("switch", { name: "Easier chords" }).click();
  await page.getByRole("button", { name: "Faster beat" }).click();
  await expect.poll(() => sql("SELECT play_transpose, play_capo, play_simplify, play_tempo FROM list_songs WHERE list_id = $1", [lists[0]])).toEqual([
    { play_transpose: 2, play_capo: 2, play_simplify: true, play_tempo: 75 },
  ]);
  await page.getByRole("link", { name: "Print page" }).click();
  await expect(page).toHaveURL(`/lists/${lists[0]}/songs/${id}/print`);
  const here = "Capo 2 · C shapes · sounds in D · 4/4 · 75 bpm · easier chords";
  await expect(page.getByText(here)).toBeVisible();
  await expect(page.getByText("One · 1 of 1")).toBeVisible();
  const easier = await chords(page);
  expect(easier).not.toContain("G7");
  await page.goto(`/lists/${lists[0]}/print`);
  await expect(page.getByText(here)).toBeVisible();
  expect(await chords(page)).toEqual(easier);
  for (const other of [`/lists/${lists[1]}/print`, `/songs/${id}/print`]) {
    await page.goto(other);
    await expect(page.getByText("No capo · key of C · 4/4 · 70 bpm", { exact: true })).toBeVisible();
    expect(await chords(page)).toContain("G7");
  }
});

test("More leads to the sheet and Back to the same play screen", async ({ page }) => {
  const id = await songId("Silent Night");
  const list = await makeList("Way", ["Silent Night"]);
  for (const play of [`/songs/${id}`, `/lists/${list}/songs/${id}`]) {
    await page.goto(play);
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("link", { name: "Print page" }).click();
    await expect(page).toHaveURL(`${play}/print`);
    await page.getByRole("link", { name: "Back" }).click();
    await expect(page).toHaveURL(play);
    await expect(page.getByRole("button", { name: "Key up" })).toBeVisible();
  }
  await page.goto(`/lists/${list}`);
  await page.getByRole("link", { name: "Print list" }).click();
  await expect(page.getByText("Way · 1 of 1")).toBeVisible();
});

test("an empty list and wrong addresses", async ({ page }) => {
  const id = await songId("Danny Boy");
  const empty = await makeList("Empty", []);
  await page.goto(`/lists/${empty}`);
  await expect(page.getByRole("heading", { name: "Empty" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Print list" })).toHaveCount(0);
  await page.goto(`/lists/${empty}/print`);
  await expect(page.getByText("No songs in this list.")).toBeVisible();
  for (const path of [`/songs/${NOTHING}/print`, "/songs/x/print", `/lists/${NOTHING}/print`, "/lists/x/print", `/lists/${empty}/songs/${id}/print`]) {
    expect((await page.goto(path))!.status(), path).toBe(404);
  }
});

test("printing changes nothing in the database", async ({ page, request }) => {
  const id = await songId("Printed");
  const list = await makeList("Still", ["Printed", "Danny Boy"], "A note");
  const before = await rows();
  for (const path of [`/songs/${id}/print`, `/lists/${list}/songs/${id}/print`, `/lists/${list}/print`]) {
    for (const query of ["", "diagrams=0", "notes=1", "columns=2", "diagrams=0&notes=1", "diagrams=0&columns=2", "notes=1&columns=2", "diagrams=0&notes=1&columns=2"]) {
      expect((await request.get(`${path}?${query}`)).status()).toBe(200);
    }
    await page.goto(path);
    await page.emulateMedia({ media: "print" });
  }
  expect(await rows()).toEqual(before);
});
