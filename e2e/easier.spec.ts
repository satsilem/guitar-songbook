import { expect, test, type Page } from "@playwright/test";
import { songId, sql } from "./db.ts";

const chords = (page: Page) => page.locator(".song-chord").allTextContents();
const row = async (id: string) => (await sql("SELECT * FROM songs WHERE id = $1", [id]))[0];
const more = (page: Page) => page.getByRole("button", { name: "More" }).click();

test("easier chords are marked, counted and remembered", async ({ page }, info) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo, tempo_bpm)
     VALUES ('Seventh song', '[G7]One [B7]two [Am7]three [G7]four', 'G', 0, 90) RETURNING id`,
  );
  const before = await row(id);
  await page.goto(`/songs/${id}`);
  await more(page);
  await page.getByRole("switch", { name: "Easier chords" }).click();
  await expect(page.locator(".song-chord[data-easier]")).toHaveCount(3);
  expect(await chords(page)).toEqual(["G", "B7", "Am", "G"]);
  await expect(page.locator(".song-chord[data-easier]").first()).toHaveCSS("text-decoration-style", "dotted");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Sounds in G, no capo, G shapes, 2 easier");
  await page.screenshot({ path: `.tmp/shots/easier-${info.project.name}.png` });

  await expect.poll(async () => (await row(id)).play_simplify).toBe(true);
  await page.reload();
  expect(await chords(page)).toEqual(["G", "B7", "Am", "G"]);
  expect(await row(id)).toEqual({ ...before, play_simplify: true });

  await more(page);
  await page.getByRole("switch", { name: "Easier chords" }).click();
  expect(await chords(page)).toEqual(["G7", "B7", "Am7", "G7"]);
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("the easiest capo is one tap and keeps the sound", async ({ page }, info) => {
  const id = await songId("Silent Night");
  await sql("UPDATE songs SET play_capo = 0, play_transpose = 0 WHERE id = $1", [id]);
  const before = await row(id);
  await page.goto(`/songs/${id}`);
  await expect(page.getByText("Sounds in Bb, no capo, Bb shapes")).toBeVisible();
  await more(page);
  await page.screenshot({ path: `.tmp/shots/more-${info.project.name}.png` });
  await page.getByRole("button", { name: "Use capo 3" }).click();
  await expect(page.getByText("In use now")).toBeVisible();
  await expect(page.getByText("Sounds in Bb, capo 3, G shapes")).toBeVisible();
  await expect.poll(async () => (await row(id)).play_capo).toBe(3);
  expect(await row(id)).toEqual({ ...before, play_capo: 3 });
});
