import { expect, test } from "@playwright/test";
import { sql } from "./db.ts";

test("the list shows, searches and filters songs", async ({ page }, info) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/songs$/);
  await expect(page.getByText("5 songs")).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
  await page.screenshot({ path: `.tmp/shots/list-${info.project.name}.png`, fullPage: true });

  await page.getByRole("searchbox").fill("grace");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("1 of 5 songs")).toBeVisible();
  await expect(page.getByRole("link", { name: /Amazing Grace/ })).toBeVisible();

  await page.goto("/songs?tag=christmas");
  await expect(page.getByText("1 of 5 songs")).toBeVisible();
  await expect(page.getByRole("link", { name: /Silent Night/ })).toBeVisible();

  await page.goto("/songs?q=100%25");
  await expect(page.getByText("Nothing matches.")).toBeVisible();
});

test("search ignores accents and case", async ({ page }) => {
  await sql("INSERT INTO songs (title, body, original_key, play_capo) VALUES ('Αγάπη μου', 'x', 'C', 0)");
  await page.goto(`/songs?q=${encodeURIComponent("αγαπη")}`);
  await expect(page.getByRole("link", { name: /Αγάπη μου/ })).toBeVisible();
  await sql("DELETE FROM songs WHERE title = 'Αγάπη μου'");
});

test("an unknown song is a 404", async ({ page }) => {
  expect((await page.goto("/songs/nope"))?.status()).toBe(404);
  expect((await page.goto("/songs/00000000-0000-4000-8000-000000000000"))?.status()).toBe(404);
});
