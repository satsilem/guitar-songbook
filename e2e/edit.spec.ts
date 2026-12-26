import { expect, test } from "@playwright/test";
import { songId, sql } from "./db.ts";

const count = async (title: string) =>
  Number((await sql("SELECT count(*) FROM songs WHERE title = $1", [title]))[0].count);

test("a pasted song is converted, checked, saved, edited and deleted", async ({ page }, info) => {
  const title = `Pasted ${info.project.name}`;
  await page.goto("/songs/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Chords above lyrics", { exact: true }).fill(
    "Verse 1\nG       C\nAmazing grace\nG  C  Dx7\n\nChorus:\n     Am\nΚαλημέρα",
  );
  await page.getByRole("button", { name: "Convert to song text" }).click();
  await expect(page.getByLabel(/Song text/)).toHaveValue(/\[G\]Amazing \[C\]grace/);
  await expect(page.getByLabel(/Song text/)).toHaveValue(/Καλημ\[Am\]έρα/);
  await expect(page.getByLabel("Key of these chords")).toHaveValue("G");
  await expect(page.getByText("G is a guess")).toBeVisible();
  await expect(page.getByText(/Not recognised.*Dx7/)).toBeVisible();
  await expect(page.getByTestId("preview").locator(".song-chord")).toHaveCount(6);
  await page.screenshot({ path: `.tmp/shots/new-${info.project.name}.png`, fullPage: true });

  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Sounds in G, no capo, G shapes")).toBeVisible();

  // Play it differently, then change the stored capo: play starts again from the song.
  await page.getByRole("button", { name: "Key up" }).click();
  await expect.poll(async () => (await sql("SELECT play_transpose FROM songs WHERE title = $1", [title]))[0].play_transpose).toBe(1);
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Title").fill(`${title} two`);
  await page.getByLabel("Capo for these chords").fill("2");
  await page.getByLabel("Tags, separated").fill("Easy, easy, Lesson");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByText("Sounds in A, capo 2, G shapes")).toBeVisible();
  const [song] = await sql("SELECT tags, play_transpose, play_capo FROM songs WHERE title = $1", [`${title} two`]);
  expect(song).toEqual({ tags: ["easy", "lesson"], play_transpose: 0, play_capo: 2 });

  await page.getByRole("link", { name: "Songs" }).click();
  await expect(page.getByRole("link", { name: new RegExp(`${title} two`) })).toBeVisible();

  const others = Number((await sql("SELECT count(*) FROM songs"))[0].count) - 1;
  await page.getByRole("link", { name: new RegExp(`${title} two`) }).click();
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.screenshot({ path: `.tmp/shots/delete-${info.project.name}.png` });
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await count(`${title} two`)).toBe(1);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete song" }).click();
  await expect(page).toHaveURL(/\/songs$/);
  expect(await count(`${title} two`)).toBe(0);
  expect(Number((await sql("SELECT count(*) FROM songs"))[0].count)).toBe(others);
});

test("a song without a key is refused and nothing typed is lost", async ({ page }) => {
  await page.goto("/songs/new");
  await page.getByLabel("Title").fill("No key");
  await page.getByLabel(/Song text/).fill("Words with no chords");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByText("Choose the key, for example G or Am.")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("No key");
  expect(await count("No key")).toBe(0);
});

test("the edit screen shows the stored song", async ({ page }, info) => {
  await page.goto(`/songs/${await songId("Silent Night")}/edit`);
  await expect(page.getByLabel("Capo for these chords")).toHaveValue("3");
  await expect(page.getByLabel("Key of these chords")).toHaveValue("G");
  await page.screenshot({ path: `.tmp/shots/edit-${info.project.name}.png`, fullPage: true });
});

test("the rhythm, the capo and the way to YouTube show while playing", async ({ page }, info) => {
  const title = `Details ${info.project.name}`;
  await page.goto("/songs/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel(/Song text/).fill("[G]One");
  await page.getByLabel("Capo for these chords").fill("3");
  await page.getByLabel("Rhythm or style").fill("Slow waltz, fingerpicked");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByTestId("style")).toHaveText("Slow waltz, fingerpicked");
  await expect(page.locator("main .capo")).toHaveText("capo 3");
  const search = page.getByRole("link", { name: "Find on YouTube" });
  await expect(search).toHaveAttribute("href", /^https:\/\/www\.youtube\.com\/results\?search_query=Details/);
  await expect(search).toHaveAttribute("target", "_blank");
  await page.screenshot({ path: `.tmp/shots/details-${info.project.name}.png` });

  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByLabel("Rhythm or style")).toHaveValue("Slow waltz, fingerpicked");
  await page.getByLabel(/YouTube link/).fill("https://example.com/video");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByText("The YouTube link starts with")).toBeVisible();
  await page.getByLabel(/YouTube link/).fill("https://youtu.be/abc");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByRole("link", { name: "Play on YouTube" })).toHaveAttribute("href", "https://youtu.be/abc");

  const id = await songId(title);
  await page.goto(`/songs/${id}/print`);
  await expect(page.getByText("Slow waltz, fingerpicked")).toBeVisible();
  await page.goto(`/songs?q=${encodeURIComponent(title)}`);
  await expect(page.locator("li .capo")).toHaveText("Capo 3");
  await page.screenshot({ path: `.tmp/shots/details-list-${info.project.name}.png` });
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});
