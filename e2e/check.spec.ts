import { expect, test, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";

const LIST = "Check list";
const mine = "title LIKE 'Check %'";

test.beforeEach(async () => {
  await sql(`DELETE FROM songs WHERE ${mine}`);
  await sql("UPDATE songs SET tags = array_remove(tags, 'to-check')");
  await sql(
    `INSERT INTO songs (title, body, original_key, play_capo, tags, updated_at)
     SELECT t, '[Am]La [G]la', 'Am', 0, '{checktest,to-check}', '2026-01-01' FROM unnest('{Check one,Check two}'::text[]) t`,
  );
});
test.afterAll(async () => {
  await sql(`DELETE FROM songs WHERE ${mine}`);
  await sql("DELETE FROM lists WHERE name = $1", [LIST]);
});

const right = (page: Page) => page.getByRole("button", { name: "Sounds right" });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });
const next = (page: Page) => page.getByRole("link", { name: /^Next to check/ });
const tags = async (title = "Check one") => (await sql("SELECT tags FROM songs WHERE title = $1", [title]))[0].tags;
/** The row without what a check changes. */
const rest = async () => (await sql("SELECT to_jsonb(songs) - 'tags' - 'updated_at' AS row FROM songs WHERE title = 'Check one'"))[0].row;

test("a tap takes the tag off and leads to the next song, until every song is checked", async ({ page }, info) => {
  const before = await rest();
  await page.goto("/songs");
  await page.getByRole("link", { name: /^Check two/ }).click();
  await expect(right(page)).toBeVisible();
  await right(page).tap();
  await expect(page.getByText("Checked. 1 left to check.")).toBeVisible();
  // From the last one by title it goes on at the top.
  await expect(next(page)).toHaveText("Next to check: Check one");
  await page.screenshot({ path: `.tmp/shots/check-${info.project.name}.png` });
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check one");
  await right(page).tap();
  await expect(page.getByText("Checked. Every song is checked.")).toBeVisible();
  await expect(next(page)).toHaveCount(0);

  expect(await tags()).toEqual(["checktest"]);
  expect(await rest()).toEqual(before);
  const [{ later }] = await sql("SELECT updated_at > '2026-01-02' AS later FROM songs WHERE title = 'Check one'");
  expect(later).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL("/songs");
  await expect(page.getByRole("link", { name: "to-check", exact: true })).toHaveCount(0);
  await page.goto(`/songs/${await songId("Check one")}`);
  await expect(page.getByTestId("song")).toBeVisible();
  await expect(right(page)).toHaveCount(0);
});

test("Undo puts the tag back", async ({ page }) => {
  await page.goto(`/songs/${await songId("Check one")}`);
  await right(page).tap();
  await expect.poll(() => tags()).toEqual(["checktest"]);
  await undo(page).tap();
  await expect(right(page)).toBeVisible();
  expect((await tags()).toSorted()).toEqual(["checktest", "to-check"]);
  await right(page).tap();
  await expect(undo(page)).toBeVisible();
  expect(await tags()).toEqual(["checktest"]);
});

test("in a list the check is the song's, and the list leads on", async ({ page }) => {
  const list = await makeList(LIST, ["Check one", "Check two"]);
  const entries = () => sql("SELECT * FROM list_songs WHERE list_id = $1 ORDER BY position", [list]);
  const before = await entries();
  await page.goto(`/lists/${list}/songs/${await songId("Check one")}`);
  await right(page).tap();
  await expect(page.getByText("Checked. 1 left to check.")).toBeVisible();
  await expect(next(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Next: Check two" }).last()).toBeVisible();
  expect(await entries()).toEqual(before);
  expect(await tags()).toEqual(["checktest"]);
});

test("without a connection the song stays to check, and says so", async ({ page, context }) => {
  await page.goto(`/songs/${await songId("Check one")}`);
  await context.setOffline(true);
  await right(page).tap();
  await expect(page.getByText("No connection: that is not saved.")).toBeVisible();
  await expect(right(page)).toBeVisible();
  await context.setOffline(false);
  await right(page).tap();
  await expect(undo(page)).toBeVisible();
  await expect(page.getByText("No connection: that is not saved.")).toBeHidden();
  expect(await tags()).toEqual(["checktest"]);
});

test("without a session nothing is checked, and the sign-in page comes", async ({ page, context }) => {
  await page.goto(`/songs/${await songId("Check one")}`);
  await context.clearCookies();
  await right(page).tap();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await tags()).toEqual(["checktest", "to-check"]);
});
