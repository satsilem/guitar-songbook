import { expect, test, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";

// Made-up words. Bm shapes on a guitar a whole step down sound in Am.
const TITLE = "Tuning test";
const DOWN = "D G C F A D";

test.beforeEach(async () => {
  await sql("DELETE FROM songs WHERE title = $1", [TITLE]);
  await sql("INSERT INTO songs (title, body, original_key, play_capo, tuning) VALUES ($1, '[Bm]La [A]la', 'Bm', 0, $2)", [TITLE, DOWN]);
});
test.afterAll(async () => {
  await sql("DELETE FROM songs WHERE title = $1", [TITLE]);
  await sql("DELETE FROM lists WHERE name = $1", [TITLE]);
});

const label = (page: Page) => page.getByRole("status").first();
const tuning = async () => (await sql("SELECT tuning FROM songs WHERE title = $1", [TITLE]))[0].tuning;
const edit = async (page: Page) => page.goto(`/songs/${await songId(TITLE)}/edit`);
const save = (page: Page) => page.getByRole("button", { name: "Save song" }).click();

test("a song tuned down says Am everywhere", async ({ page }, info) => {
  const id = await songId(TITLE);
  await page.goto(`/songs/${id}`);
  await expect(label(page)).toHaveText("Sounds in Am, tuned D G C F A D (whole step down), no capo, Bm shapes");
  await expect(page.locator(".song-chord").first()).toHaveText("Bm");
  await expect(page.getByRole("combobox", { name: "Key" })).toHaveValue("0");
  await expect(page.getByRole("combobox", { name: "Key" }).locator("option").first()).toHaveText("Am (original)");
  await page.screenshot({ path: `.tmp/shots/tuning-${info.project.name}.png` });

  await page.goto("/songs");
  await expect(page.getByRole("link", { name: TITLE })).toHaveText(/Key Am$/);
  const list = await makeList(TITLE, [TITLE]);
  await page.goto(`/lists/${list}`);
  await expect(page.getByRole("link", { name: TITLE })).toHaveText(/Key Am$/);
  await page.goto(`/lists/${list}/songs/${id}`);
  await expect(label(page)).toHaveText(/^Sounds in Am, tuned/);

  await page.goto(`/songs/${id}/print`);
  await expect(page.getByText("Tuned D G C F A D (whole step down) · No capo · Bm shapes · sounds in Am")).toBeVisible();
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await expect(label(page)).not.toContainText("tuned");
});

test("the tuning is chosen on the form, and how the song is played stays", async ({ page }, info) => {
  await sql("UPDATE songs SET tuning = DEFAULT, play_transpose = 2 WHERE title = $1", [TITLE]);
  await edit(page);
  const choice = page.getByLabel("Tuning", { exact: true });
  await expect(choice.locator("option")).toHaveText(["Standard", "Half step down", "Whole step down", "Drop D", "Other"]);
  await expect(choice.locator("option:checked")).toHaveText("Standard");
  await choice.selectOption("Whole step down");
  await save(page);
  await expect(label(page)).toHaveText("Sounds in Bm, tuned D G C F A D (whole step down), no capo, C#m shapes");

  await edit(page);
  await choice.selectOption("Other");
  const notes = page.getByLabel("Strings, thickest first");
  await notes.fill("D A D");
  await page.getByLabel("Title").fill(`${TITLE} `);
  await save(page);
  await expect(page.getByText("The tuning is six notes, thickest string first")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue(`${TITLE} `);
  await expect(notes).toHaveValue("D A D");
  expect(await tuning()).toBe(DOWN);
  await page.screenshot({ path: `.tmp/shots/tuning-form-${info.project.name}.png`, fullPage: true });
  await notes.fill("d a d g a d");
  await save(page);
  await expect(label(page)).toContainText("tuned D A D G A D, no capo");
  await edit(page);
  await expect(choice.locator("option:checked")).toHaveText("Other");
  await expect(notes).toHaveValue("D A D G A D");
  // Looking at another choice does not lose the notes, and spaces are no tuning.
  await choice.selectOption("Standard");
  await choice.selectOption("Other");
  await expect(notes).toHaveValue("D A D G A D");
  await notes.fill("   ");
  await save(page);
  await expect(page).toHaveURL(/\/edit$/);
  expect(await tuning()).toBe("D A D G A D");

  // Another spelling of a usual one is that one, and stays as it was written.
  await sql("UPDATE songs SET tuning = 'D# G# C# F# A# D#' WHERE title = $1", [TITLE]);
  await edit(page);
  await expect(choice.locator("option:checked")).toHaveText("Half step down");
  await save(page);
  await expect(label(page)).toContainText("tuned D# G# C# F# A# D# (half step down)");
});

test("a new tuning leaves how the song is played in a list", async ({ page }) => {
  const list = await makeList(TITLE, [TITLE]);
  await sql("UPDATE list_songs SET play_transpose = 3, play_capo = 2, play_simplify = true, play_tempo = 90 WHERE list_id = $1", [list]);
  await edit(page);
  await page.getByLabel("Tuning", { exact: true }).selectOption("Half step down");
  await save(page);
  await expect(label(page)).toContainText("(half step down)");
  expect(await sql("SELECT play_transpose, play_capo, play_simplify, play_tempo FROM list_songs WHERE list_id = $1", [list])).toEqual([
    { play_transpose: 3, play_capo: 2, play_simplify: true, play_tempo: 90 },
  ]);
});

test("a new song is in standard tuning unless another is chosen", async ({ page }) => {
  await sql("DELETE FROM songs WHERE title = $1", [TITLE]);
  await page.goto("/songs/new");
  await page.getByLabel("Title").fill(TITLE);
  await page.getByLabel(/Song text/).fill("[G]La");
  await save(page);
  await expect(label(page)).toHaveText("Sounds in G, no capo, G shapes");
  expect(await tuning()).toBe("E A D G B E");
});

test("finger drawings show only where they are right", async ({ page }) => {
  const id = await songId(TITLE);
  const sheet = page.getByRole("dialog", { name: "Chords" });
  const more = page.getByRole("dialog", { name: "More" });
  const drawings = page.getByRole("list", { name: "Chords" }).getByRole("img");

  await page.goto(`/songs/${id}`);
  await page.locator(".song-chord").first().tap();
  await expect(sheet.getByRole("img")).toHaveCount(2);
  await page.goto(`/songs/${id}/print`);
  await expect(drawings).toHaveCount(2);

  await sql("UPDATE songs SET tuning = 'D A D G B E' WHERE id = $1", [id]);
  await page.goto(`/songs/${id}/print`);
  await expect(page.getByText("Tuned D A D G B E (drop D)")).toBeVisible();
  await expect(drawings).toHaveCount(0);
  const line = page.getByText("No finger drawings for this tuning.");
  await expect(line).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(line).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.goto(`/songs/${id}`);
  await page.locator(".song-chord").first().tap();
  await expect(sheet.getByText("No finger drawings for this tuning.")).toBeVisible();
  await expect(sheet.getByRole("img")).toHaveCount(0);
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "More" }).click();
  await expect(more.getByText("Easier chords")).toBeVisible();
  await expect(more.getByText("Easiest capo")).toHaveCount(0);
});

test("the database refuses a tuning that is not six notes", async () => {
  await expect(sql("UPDATE songs SET tuning = 'D A D' WHERE title = $1", [TITLE])).rejects.toThrow(/check constraint/);
});
