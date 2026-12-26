import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { songId, sql } from "./db.ts";
import { GUARD_FILE, LRCLIB } from "./env.ts";

// LRCLIB is e2e/lrclib-stub.mjs here, with made-up words. The title says which case it plays.
const CHORDS = "[Am]Hum [G]hum";

type Asked = { title: string; artist: string | null; path: string; headers: Record<string, string> };
const asked = async (title: string) => ((await (await fetch(`${LRCLIB}/seen`)).json()) as Asked[]).filter((one) => one.title === title);

/** A song of this test only, opened on its Edit screen. */
async function edit(page: Page, title: string, artist = "The Spoons") {
  await sql("DELETE FROM songs WHERE title = $1", [title]);
  await sql(
    `INSERT INTO songs (title, artist, body, original_key, play_capo, tags, source_url, copyright_status)
     VALUES ($1, $2, $3, 'Am', 0, '{to-check}', 'https://example.test/lesson', 'unknown')`,
    [title, artist, CHORDS],
  );
  await page.goto(`/songs/${await songId(title)}/edit`);
}
const row = async (title: string) =>
  (await sql("SELECT md5(body) AS body, tags, source_url, copyright_status FROM songs WHERE title = $1", [title]))[0];
const find = (page: Page) => page.getByRole("button", { name: "Find lyrics" }).click();
const text = (page: Page) => page.getByLabel(/Song text/);

test.beforeEach(({ page }) => page.route(/lrclib\.net/, (route) => route.abort()));

test("found lyrics go under the chords, and nothing is stored before Save", async ({ page }, info) => {
  const title = `Words ${info.project.name}`;
  await edit(page, title);
  const before = await row(title);
  await text(page).press("End");
  expect(await asked(title)).toEqual([]);

  await find(page);
  const versions = page.getByRole("list", { name: "Lyrics found" }).getByRole("button");
  await expect(versions).toHaveCount(2);
  await expect(versions.first()).toHaveText("The Spoons Kitchen, 3:05, 5 lines, found 5 times");
  await expect(versions.last()).toHaveText("Forks Drawer, 1:01, 2 lines, found once");
  await page.screenshot({ path: `.tmp/shots/lyrics-found-${info.project.name}.png`, fullPage: true });

  const [request, ...more] = await asked(title);
  expect(more).toEqual([]);
  expect([request.path, request.artist]).toEqual(["/api/search", "The Spoons"]);
  expect(request.headers["user-agent"]).toBe("guitar-songbook/0.1 (https://github.com/satsilem/guitar-songbook)");
  for (const name of ["origin", "referer", "cookie"]) expect(request.headers).not.toHaveProperty(name);
  expect(readFileSync(GUARD_FILE, "utf8")).toContain("watched");

  // The versions belong to the title and artist that were asked for.
  await page.getByLabel("Artist").fill("Forks");
  await expect(versions).toHaveCount(0);
  await page.getByLabel("Artist").fill("The Spoons");

  await versions.first().click();
  await expect(versions).toHaveCount(0);
  const preview = page.getByTestId("preview");
  await expect(preview.getByText("Nine buttons on the table")).toBeVisible();
  await expect(preview.getByText("(Chorus)")).toBeVisible();
  await expect(preview.locator(".song-chord")).toHaveText(["Am", "G"]);
  await expect(page.getByText(/Check the words, set Copyright/)).toBeVisible();
  await expect(text(page)).toHaveValue(new RegExp(`^${CHORDS.replace(/[[\]]/g, "\\$&")}\\n\\n\\{start_of_verse: Lyrics\\}\\n`));
  await page.screenshot({ path: `.tmp/shots/lyrics-picked-${info.project.name}.png`, fullPage: true });
  expect(await row(title)).toEqual(before);

  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const after = await row(title);
  expect(after.body).not.toBe(before.body);
  expect({ ...after, body: "" }).toEqual({ ...before, body: "" });
  await sql("DELETE FROM songs WHERE title = $1", [title]);
});

test("Undo brings the earlier text back, until the text is changed by hand", async ({ page }, info) => {
  const title = `Undone ${info.project.name}`;
  await edit(page, title);
  const undo = page.getByRole("button", { name: "Undo" });
  const pick = async () => {
    await find(page);
    await page.getByRole("button", { name: /The Spoons/ }).click();
  };
  await pick();
  await undo.click();
  await expect(text(page)).toHaveValue(CHORDS);
  await expect(undo).toHaveCount(0);

  await pick();
  const picked = await text(page).inputValue();
  await text(page).fill(picked.replace("Nine", "[C]Nine"));
  await expect(undo).toHaveCount(0);

  // The words now hold a chord, so another pick leaves them and adds its own.
  await pick();
  await expect(text(page)).toHaveValue(/\[C\]Nine[^]*start_of_verse: Lyrics[^]*\nNine/);
  await sql("DELETE FROM songs WHERE title = $1", [title]);
});

test("lyrics can start a new song", async ({ page }, info) => {
  const title = `New with title alone ${info.project.name}`;
  await page.goto("/songs/new");
  await find(page);
  await expect(page.getByText("Give the song a title first.")).toBeVisible();

  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Artist").fill("Somebody");
  await find(page);
  await page.getByRole("button", { name: /The Spoons/ }).click();
  expect((await asked(title)).map(({ artist }) => artist)).toEqual(["Somebody", null]);
  await page.getByLabel("Key of these chords").selectOption("C");
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("Nine buttons on the table")).toBeVisible();
  await sql("DELETE FROM songs WHERE title = $1", [title]);
});

test("each failure says what happened and keeps the form", async ({ page, context }, info) => {
  await page.goto("/songs/new");
  await text(page).fill(CHORDS);
  const button = page.getByRole("button", { name: /Find lyrics|Looking/ });
  for (const [kind, message] of [
    ["busy", "LRCLIB is busy. Try again in 30 seconds."],
    ["nothing", "No lyrics found."],
    ["instrumental", "LRCLIB has this song only as instrumental, without words."],
  ]) {
    await page.getByLabel("Title").fill(`${kind} ${info.project.name}`);
    await find(page);
    await expect(page.getByText(message)).toBeVisible();
  }

  const slow = `slow ${info.project.name}`;
  await page.getByLabel("Title").fill(slow);
  await find(page);
  await expect(button).toHaveText("Looking");
  await button.click({ force: true }); // a second tap while it waits asks nothing
  await expect(page.getByText("LRCLIB did not answer in 8 seconds. Try again.")).toBeVisible({ timeout: 12_000 });
  expect(await asked(slow)).toHaveLength(1);
  await expect(button).toHaveText("Find lyrics");

  await context.setOffline(true);
  await find(page);
  await expect(page.getByText("No connection. Check it and try again.")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByLabel("Title")).toHaveValue(slow);
  await expect(text(page)).toHaveValue(CHORDS);
});

test("Find chords opens a web search in a new tab", async ({ page }) => {
  await page.goto(`/songs/${await songId("Greensleeves")}/edit`);
  const link = page.getByRole("link", { name: "Find chords" });
  await expect(link).toHaveAttribute("href", "https://www.google.com/search?q=Greensleeves+chords");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await page.getByLabel("Artist").fill("The Spoons");
  await expect(link).toHaveAttribute("href", "https://www.google.com/search?q=Greensleeves+The+Spoons+chords");
});
