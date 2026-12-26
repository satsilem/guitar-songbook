import { expect, test, type Page } from "@playwright/test";
import { makeList, meanwhile, songId, sql } from "./db.ts";

const TITLE = "Star test";

test.beforeEach(async () => {
  await sql("DELETE FROM songs WHERE title = $1", [TITLE]);
  await sql("UPDATE songs SET starred_at = NULL");
  await sql("INSERT INTO songs (title, body, original_key, play_capo, tags) VALUES ($1, '[Am]La [G]la', 'Am', 0, '{startest}')", [TITLE]);
});
test.afterAll(async () => {
  await sql("DELETE FROM songs WHERE title = $1", [TITLE]);
  await sql("DELETE FROM lists WHERE name = $1", [TITLE]);
});

const star = (page: Page) => page.getByRole("button", { name: "Star", exact: true });
const filter = (page: Page) => page.getByRole("link", { name: "Starred", exact: true });
const rows = (page: Page) => page.getByRole("main").getByRole("listitem");
const starred = async () => (await sql("SELECT starred_at IS NOT NULL AS on FROM songs WHERE title = $1", [TITLE]))[0].on;
/** The whole row without its star. */
const rest = async () => (await sql("SELECT to_jsonb(songs) - 'starred_at' AS row FROM songs WHERE title = $1", [TITLE]))[0].row;

test("a starred song is in the Starred view, until the star is taken off", async ({ page }, info) => {
  const before = await rest();
  await page.goto("/songs");
  await filter(page).click();
  await expect(page.getByText("No starred songs yet. Open a song and tap the star.")).toBeVisible();

  await page.goto(`/songs/${await songId(TITLE)}`);
  await expect(star(page)).toHaveAttribute("aria-pressed", "false");
  await star(page).tap();
  await expect(star(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(starred).toBe(true);
  expect(await rest()).toEqual(before);
  await page.screenshot({ path: `.tmp/shots/star-${info.project.name}.png` });

  await page.getByRole("link", { name: "Songs", exact: true }).click();
  await expect(page.getByRole("link", { name: TITLE })).toHaveText(/Starred ★.*Key Am$/);
  await expect(page.getByRole("link", { name: "Danny Boy" })).not.toContainText("Starred");
  await filter(page).click();
  await expect(page).toHaveURL("/songs?starred=1");
  await expect(filter(page)).toHaveAttribute("aria-current", "true");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(/^1 of \d+ songs$/)).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/starred-${info.project.name}.png` });

  // It stays on beside a tag and a search.
  await page.getByRole("link", { name: "startest", exact: true }).click();
  await expect(page).toHaveURL("/songs?tag=startest&starred=1");
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Search songs").fill("danny");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/starred=1/);
  await expect(page.getByText("Nothing matches.")).toBeVisible();

  await page.goto("/songs?starred=1");
  await page.getByRole("link", { name: TITLE }).click();
  await star(page).tap();
  await expect.poll(starred).toBe(false);
  await page.goBack();
  await expect(page.getByText("No starred songs yet.")).toBeVisible();
  expect(await rest()).toEqual(before);
});

test("a star from a list is the song's, and an edit keeps it", async ({ page }) => {
  const id = await songId(TITLE);
  const list = await makeList(TITLE, [TITLE]);
  await page.goto(`/lists/${list}/songs/${id}`);
  await star(page).tap();
  await expect.poll(starred).toBe(true);
  await page.reload();
  await expect(star(page)).toHaveAttribute("aria-pressed", "true");
  await page.goto(`/songs/${id}/edit`);
  await page.getByLabel("Notes").fill("New");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(star(page)).toHaveAttribute("aria-pressed", "true");
  expect(await starred()).toBe(true);
});

test("a song read before its star was saved shows it when it arrives", async ({ page }) => {
  const id = await songId(TITLE);
  await page.goto(`/songs/${id}`);
  // The save waits for this transaction, the page does not: it reads the song without its star.
  await meanwhile("SELECT 1 FROM songs WHERE id = $1 FOR UPDATE", [id], async () => {
    await star(page).tap();
    await page.goto(`/songs/${id}`);
    await expect(star(page)).toHaveAttribute("aria-pressed", "false");
  });
  await expect.poll(starred).toBe(true);
  await page.getByRole("button", { name: "Key up" }).tap(); // refreshes the page
  await expect(star(page)).toHaveAttribute("aria-pressed", "true");
});

test("without a connection the star goes back and says so", async ({ page, context }) => {
  await page.goto(`/songs/${await songId(TITLE)}`);
  await context.setOffline(true);
  await star(page).tap();
  await expect(page.getByText("No connection: the star is not saved.")).toBeVisible();
  await expect(star(page)).toHaveAttribute("aria-pressed", "false");
  await context.setOffline(false);
  await star(page).tap();
  await expect(page.getByText("No connection: the star is not saved.")).toBeHidden();
  await expect.poll(starred).toBe(true);
});

test("without a session nothing is starred, and the sign-in page comes", async ({ page, context }) => {
  await page.goto(`/songs/${await songId(TITLE)}`);
  await context.clearCookies();
  await star(page).tap();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await starred()).toBe(false);
});
