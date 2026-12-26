import { expect, test, type Page } from "@playwright/test";
import { sql } from "./db.ts";

const mine = "tags && '{findtest}'";
test.beforeEach(async () => {
  await sql(`DELETE FROM songs WHERE ${mine}`);
  await sql(
    `INSERT INTO songs (title, artist, style, body, original_key, play_capo, tags) VALUES
       ('Find apple', 'The Quinces', 'Folk rock, arpeggios', '[G]secretwords [C]la', 'G', 0, '{findtest}'),
       ('Find berry', 'Zed', 'Slow quince waltz', '[G]la [F]la', 'G', 0, '{findtest}'),
       ('Quince tart', NULL, NULL, '[Bm]la', 'Bm', 0, '{findtest,to-check}')`,
  );
});
test.afterAll(async () => void (await sql(`DELETE FROM songs WHERE ${mine}`)));

const field = (page: Page) => page.getByLabel("Search songs");
const rows = (page: Page) => page.getByRole("main").getByRole("listitem");
const all = async () => Number((await sql("SELECT count(*) FROM songs"))[0].count);
const chip = (page: Page, name: string) => page.getByRole("link", { name, exact: true });

test("typing narrows by title, artist and style, keeping every letter", async ({ page }, info) => {
  await page.goto("/songs");
  await expect(page.getByText(`${await all()} songs`, { exact: true })).toBeVisible();
  await field(page).pressSequentially("quince", { delay: 0 });
  await expect(field(page)).toHaveValue("quince");
  await expect(page).toHaveURL("/songs?q=quince");
  // Found by title first, then by artist, then by style.
  await expect(rows(page)).toHaveText([/^Quince tart/, /^Find apple/, /^Find berry/]);
  await expect(page.getByRole("status")).toHaveText(`3 of ${await all()} songs`);
  await page.screenshot({ path: `.tmp/shots/find-${info.project.name}.png` });
  // Above the keyboard of a phone, which covers the lower 40%.
  if (info.project.name === "phone") expect((await rows(page).first().boundingBox())!.y).toBeLessThan(400);
  await field(page).press("Enter");
  await expect(field(page)).not.toBeFocused();
  await expect(rows(page)).toHaveCount(3);
});

test("the filters combine, and Show all songs clears them", async ({ page }) => {
  await page.goto("/songs");
  await page.getByLabel("Key").selectOption("G");
  await chip(page, "No barre").click();
  await chip(page, "findtest").click();
  await expect(rows(page)).toHaveText([/^Find apple/]);
  await page.getByLabel("Style").selectOption("waltz");
  await expect(page.getByText("Nothing matches.")).toBeVisible();
  await page.getByLabel("Style").selectOption("fingerpicked");
  await expect(rows(page)).toHaveCount(1);
  await field(page).fill("apple");
  await expect(page).toHaveURL("/songs?q=apple&tag=findtest&style=fingerpicked&key=G&easy=1");
  await chip(page, "No barre").click();
  await expect(page).toHaveURL("/songs?q=apple&tag=findtest&style=fingerpicked&key=G");
  await page.getByRole("link", { name: "Show all songs" }).click();
  await expect(page).toHaveURL("/songs");
  await expect(field(page)).toHaveValue("");
  await expect(page.getByLabel("Style")).toHaveValue("");
  await expect(rows(page)).toHaveCount(await all());
});

test("Back keeps the view, and goes through the views", async ({ page }) => {
  await page.goto("/songs");
  await chip(page, "findtest").click();
  await field(page).fill("zed");
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("link", { name: /^Find berry/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find berry");
  await page.goBack();
  await expect(field(page)).toHaveValue("zed");
  await expect(rows(page)).toHaveText([/^Find berry/]);
  await page.goBack();
  await expect(page).toHaveURL("/songs");
  await expect(field(page)).toHaveValue("");
  await expect(rows(page)).toHaveCount(await all());
});

test("Back after a song was checked shows the same view, up to date", async ({ page }) => {
  await page.goto("/songs?tag=to-check");
  await field(page).fill("quince");
  await expect(rows(page)).toHaveText([/^Quince tart/]);
  await page.getByRole("link", { name: /^Quince tart/ }).click(); // before the address got the last letter
  await page.getByRole("button", { name: "Sounds right" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.goBack();
  await expect(field(page)).toHaveValue("quince");
  await expect(page.getByText("Nothing matches.")).toBeVisible();
});

test("a new song is in the list that Back returns to", async ({ page }) => {
  await page.goto("/songs");
  await page.getByRole("link", { name: "Add song" }).click();
  await page.getByLabel("Title").fill("Find cherry");
  await page.getByLabel("Tags").fill("findtest");
  await page.getByRole("textbox", { name: /^Song/ }).fill("[G]la");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find cherry");
  await page.goBack();
  await page.goBack();
  await field(page).fill("cherry");
  await expect(rows(page)).toHaveText([/^Find cherry/]);
});

test("letters typed before the page is ready count", async ({ page }) => {
  let ready = () => {};
  const wait = new Promise<void>((resolve) => (ready = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto("/songs", { waitUntil: "commit" });
  await field(page).fill("zed");
  await expect(rows(page)).toHaveCount(await all());
  ready();
  await expect(rows(page)).toHaveText([/^Find berry/]);
  await expect(field(page)).toHaveValue("zed");
});

test("the address filters the first paint, also without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/songs?tag=findtest&easy=1");
  await expect(rows(page)).toHaveText([/^Find apple/]);
  await field(page).fill("berry");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("Nothing matches.")).toBeVisible();
  await chip(page, "No barre").click();
  await expect(rows(page)).toHaveText([/^Find berry/]);
  await context.close();
});

test("no song's text goes along with the list", async ({ page }) => {
  const html = await (await page.request.get("/songs")).text();
  expect(html).toContain("Find apple");
  expect(html).not.toContain("secretwords");
});

test("a list offers the songs of an artist too", async ({ page }) => {
  const [{ id }] = await sql("INSERT INTO lists (name) VALUES ('Find list') RETURNING id");
  await page.goto(`/lists/${id}`);
  await field(page).fill("quinces");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("button", { name: "Add Find apple" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Find berry" })).toHaveCount(0);
  await sql("DELETE FROM lists WHERE id = $1", [id]);
});
