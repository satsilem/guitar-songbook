import { expect, test, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";

const sheet = (page: Page) => page.getByRole("dialog", { name: "Similar songs" });

async function find(page: Page) {
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Find", exact: true }).click();
}

test("a song shows the similar ones with the reason, and opens them", async ({ page }, info) => {
  const id = await songId("Amazing Grace");
  const list = await makeList("From here", ["Amazing Grace"]);
  await page.goto(`/lists/${list}/songs/${id}`);
  await find(page);
  const songs = sheet(page).getByRole("listitem");
  await expect(songs).toHaveCount(2);
  await expect(songs.nth(0)).toContainText(/Silent Night.*shares 3 of your 4 chords/);
  await expect(songs.nth(1)).toContainText(/Auld Lang Syne.*similar pattern in another key, close tempo/);
  await page.screenshot({ path: `.tmp/shots/similar-${info.project.name}.png` });
  await songs.nth(0).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Silent Night", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/lists/${list}/songs/${id}$`));
  await sql("TRUNCATE lists CASCADE");
});

test("a song like no other says so", async ({ page }) => {
  await sql("INSERT INTO songs (title, body, original_key, play_capo) VALUES ('Alone', '[Ebm]One [Abdim]two', 'Ebm', 0)");
  await page.goto(`/songs/${await songId("Alone")}`);
  await find(page);
  await expect(sheet(page).getByText("No song in your library is close enough to this one yet.")).toBeVisible();
  await sql("DELETE FROM songs WHERE title = 'Alone'");
});

test("nothing goes to Google before a tap, and then only the title and the artist", async ({ page, context }) => {
  const asked: string[] = [];
  await context.route(/google/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ body: "Search results" });
  });
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await find(page);
  const link = sheet(page).getByRole("link", { name: "Look for new songs on Google" });
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await link.hover();
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  const opened = context.waitForEvent("page");
  await link.click();
  await expect((await opened).getByText("Search results")).toBeVisible();
  expect(asked).toHaveLength(1);
  const url = new URL(asked[0]);
  expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'songs like "Danny Boy" Frederic Weatherly' });
  await expect(sheet(page)).toBeVisible();
});
