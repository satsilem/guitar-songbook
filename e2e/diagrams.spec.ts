import { expect, test, type Page } from "@playwright/test";
import { songId, sql } from "./db.ts";

const sheet = (page: Page) => page.getByRole("dialog", { name: "Chords" });
const names = (page: Page) => sheet(page).getByRole("heading", { level: 3 }).allTextContents();

test("a tapped chord opens its diagram", async ({ page }, info) => {
  const id = await songId("Silent Night");
  await sql("UPDATE songs SET play_capo = 3, play_transpose = 0 WHERE id = $1", [id]);
  await page.goto(`/songs/${id}`);
  await page.locator(".song-chord", { hasText: "D7" }).first().tap();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByRole("group", { name: "Play controls" })).toBeVisible();
  expect(await names(page)).toEqual(["G", "D7", "C"]);
  await expect(sheet(page).locator("[data-picked]")).toHaveText(/^D7/);
  await expect(sheet(page).getByRole("img", { name: "G, frets 3 2 0 0 0 3" })).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/chords-${info.project.name}.png` });
  await page.getByRole("button", { name: "Close" }).click();

  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Capo down" }).click();
  await page.getByRole("button", { name: "More" }).press("Enter");
  await page.getByRole("button", { name: "Chords" }).press("Enter");
  await expect(page.getByRole("dialog", { name: "More" })).toBeHidden();
  expect(await names(page)).toEqual(["Bb", "F7", "Eb"]);
  await expect(sheet(page).getByRole("img", { name: "Eb, frets x 6 8 8 8 6" })).toBeVisible();
  await expect(sheet(page).locator("[data-picked]")).toHaveCount(0);
  await page.screenshot({ path: `.tmp/shots/barres-${info.project.name}.png` });
  await sql("UPDATE songs SET play_capo = 3 WHERE id = $1", [id]);
});

test("the words of a line start under its first chord", async ({ page }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo)
     VALUES ('Edges', E'[Am] One line here\\n  [Bdim]Two lines here\\n[F#m7b5]  Three [Emmaj9]lines [Bm/F#]here', 'Am', 0) RETURNING id`,
  );
  await page.goto(`/songs/${id}`);
  await expect(page.locator(".song-line")).toHaveCount(3);
  const edges = await page.locator(".song-line").evaluateAll((lines) =>
    lines.map((line) => {
      const text = line.querySelector(".song-text")!;
      return [text.textContent!.trim(), Math.round(text.getBoundingClientRect().x - line.getBoundingClientRect().x), /^\s/.test(text.textContent!)];
    }),
  );
  expect(edges).toEqual([["One", 0, false], ["Two", 0, false], ["Three", 0, false]]);
  await page.locator(".song-chord", { hasText: "Bdim" }).tap();
  expect(await names(page)).toEqual(["Am", "Bdim", "F#m7b5", "Emmaj9", "Bm/F#"]);
  await expect(sheet(page).getByRole("img")).toHaveCount(5);
  await page.screenshot({ path: `.tmp/shots/shapes-${test.info().project.name}.png` });
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("a chord with no stored shape says so, and a slash chord names its bass", async ({ page }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo)
     VALUES ('Odd chords', '[N.C.]One [Dx7]two [C7alt]three [Eb/G]four [D/F#]five', 'G', 0) RETURNING id`,
  );
  await page.goto(`/songs/${id}`);
  await page.locator(".song-chord", { hasText: "Dx7" }).tap();
  await expect(sheet(page).getByText("No shape stored for Dx7")).toBeVisible();
  await expect(sheet(page).getByText("No shape stored for C7alt")).toBeVisible();
  expect(await names(page)).toEqual(["Dx7", "C7alt", "Eb/Gbass G", "D/F#"]);
  await page.getByRole("button", { name: "Close" }).click();
  // "N.C." means nothing is played, so a tap there is a tap on the song.
  await page.locator(".song-chord", { hasText: "N.C." }).tap();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByRole("group", { name: "Play controls" })).toBeHidden();
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});
