import { expect, test, type Page } from "@playwright/test";
import { songId, sql } from "./db.ts";

const bars = (page: Page) => page.getByRole("list", { name: "Bars" }).getByRole("listitem");
const chords = async (page: Page) => (await bars(page).locator("span:last-child").allTextContents()).join(" ");
const numerals = async (page: Page) => (await bars(page).locator("span:first-child").allTextContents()).join(" ");
const drawn = async (page: Page) => (await page.locator("main > ul").filter({ has: page.locator("svg") }).locator("h3").allTextContents()).join(" ");
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const rows = () =>
  sql(`SELECT (SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM songs t) AS songs,
              (SELECT md5(string_agg(t::text, '|' ORDER BY t::text)) FROM lists t) AS lists,
              (SELECT md5(string_agg(t::text, '|' ORDER BY t::text)) FROM list_songs t) AS entries`);

test("the songs lead to the progressions by style", async ({ page }, info) => {
  await page.goto("/songs");
  expect(await noOverflow(page)).toBe(true);
  await page.getByRole("link", { name: "Learn" }).click();
  await expect(page).toHaveURL("/progressions");
  await expect(page.locator("main h2")).toHaveCount(5);
  await expect(page.locator("main section a")).toHaveCount(18);
  await page.getByText("How to read the numerals").click();
  const help = page.getByTestId("numerals-help");
  await expect(help).toBeVisible();
  expect((await help.innerText()).split(/\s+/).length).toBeLessThanOrEqual(80);
  expect(await noOverflow(page)).toBe(true);
  await page.screenshot({ path: `.tmp/shots/progressions-${info.project.name}.png`, fullPage: true });
  await page.getByRole("link", { name: /^Andalusian/ }).click();
  await expect(page).toHaveURL("/progressions/andalusian");
  await expect.poll(() => chords(page)).toBe("Am G F E");
});

test("the key changes the chords and not the numerals, and stays in the address", async ({ page }) => {
  await page.goto("/progressions");
  await page.getByRole("link", { name: /^Four chords I V vi IV/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Four chords" })).toBeVisible();
  await expect.poll(() => chords(page)).toBe("G D Em C");
  expect([await numerals(page), await drawn(page)]).toEqual(["I V vi IV", "G D Em C"]);
  await page.getByRole("button", { name: "Key up" }).click();
  await expect.poll(() => chords(page)).toBe("Ab Eb Fm Db");
  expect([await numerals(page), await drawn(page)]).toEqual(["I V vi IV", "Ab Eb Fm Db"]);
  await expect(page).toHaveURL("/progressions/four-chords?key=Ab");
  await page.reload();
  await expect.poll(() => chords(page)).toBe("Ab Eb Fm Db");
  await page.getByLabel("Key", { exact: true }).last().selectOption("D");
  await expect.poll(() => chords(page)).toBe("D A Bm G");
  // However often the key changed, it is one step back.
  await page.goBack();
  await expect(page).toHaveURL("/progressions");

  // Away to a song and back: the bars are those of the key in the address.
  await page.goto("/progressions/andalusian");
  await page.getByRole("button", { name: "Key up" }).dblclick();
  await expect(page).toHaveURL("/progressions/andalusian?key=Bm");
  await expect.poll(() => chords(page)).toBe("Bm A G F#");
  await page.getByRole("link", { name: "Greensleeves" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Greensleeves" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/progressions/andalusian?key=Bm");
  await expect(bars(page).first()).toContainText("Bm");
  await page.getByRole("button", { name: "Key up" }).click();
  await expect(bars(page).first()).toContainText("Cm");

  await page.goto(`/progressions/andalusian?key=${encodeURIComponent("Cm")}`);
  await page.getByRole("button", { name: "Key up" }).click();
  await page.reload();
  await expect.poll(() => chords(page)).toBe("C#m B A G#");
  await page.goto("/progressions/four-chords?key=Am");
  await expect.poll(() => chords(page)).toBe("G D Em C");
  expect((await page.goto("/progressions/nothing"))!.status()).toBe(404);
});

test("sevenths and a capo change what is shown, and nothing is saved", async ({ page }, info) => {
  const before = await rows();
  await page.goto("/progressions/blues-12");
  await expect(page.getByRole("switch", { name: "Sevenths" })).toBeChecked();
  await expect.poll(() => chords(page)).toBe("A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 A7");
  expect(await drawn(page)).toBe("A7 D7 E7");
  expect(await noOverflow(page)).toBe(true);
  await page.getByRole("switch", { name: "Sevenths" }).click();
  await expect.poll(() => chords(page)).toBe("A A A A D D A A E D A A");
  expect(await numerals(page)).toBe("I I I I IV IV I I V IV I I");

  await page.goto("/progressions/three-chords?key=C");
  await expect(page.getByText("Easier shapes: capo 3, A shapes")).toBeVisible();
  await page.getByRole("switch", { name: "Easier shapes" }).click();
  await expect(page.getByText("Sounds in C, capo 3, A shapes")).toBeVisible();
  await expect.poll(() => chords(page)).toBe("A D A E");
  expect([await drawn(page)]).toEqual(["A D E"]);
  await page.screenshot({ path: `.tmp/shots/practice-${info.project.name}.png`, fullPage: true });
  await page.goto("/progressions/four-chords");
  await expect(page.getByRole("switch", { name: "Sevenths" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Easier shapes" })).toHaveCount(0);
  expect(await rows()).toEqual(before);
});

test("the bars light up with the beat after a bar to count in, and go round", async ({ page }, info) => {
  const lit = () => bars(page).evaluateAll((all) => all.findIndex((bar) => bar.hasAttribute("data-lit")));
  const playing = (title: string) => page.getByRole("region", { name: "Playing" }).locator("div", { hasText: title }).locator("h3");
  await page.clock.install();
  await page.goto("/progressions/blues-12");
  await page.clock.pauseAt(Date.now() + 3_600_000);
  await expect(page.getByRole("group", { name: "Tempo" })).toContainText("80");
  await page.getByRole("button", { name: "Beat", exact: true }).click();
  const bar = 4 * 750; // four beats at 80
  await page.clock.runFor(bar / 8);
  for (let beat = 1; beat <= 3; beat++) {
    expect(await lit()).toBe(-1);
    await page.clock.runFor(750);
  }
  await expect(page.getByText("Count in")).toBeVisible();
  await expect(playing("Next")).toHaveText("A7");
  await page.clock.runFor(750);
  expect(await lit()).toBe(0);
  await page.clock.runFor(bar * 3);
  expect(await lit()).toBe(3);
  await expect(playing("Now")).toHaveText("A7");
  await expect(playing("Next")).toHaveText("D7");
  await page.screenshot({ path: `.tmp/shots/playing-${info.project.name}.png` });
  await page.clock.runFor(bar * 8);
  expect(await lit()).toBe(11);
  await expect(playing("Next")).toHaveText("A7");
  await page.clock.runFor(bar);
  expect(await lit()).toBe(0);

  // The tempo here is this page's own. A song still starts at its own.
  await page.getByRole("button", { name: "Faster beat" }).click();
  expect(await lit()).toBe(0); // the bar goes on, and the next one comes at the new tempo
  await page.clock.runFor(4 * (60_000 / 85));
  expect(await lit()).toBe(1);
  await page.getByRole("button", { name: "Beat", exact: true }).click();
  expect(await lit()).toBe(-1);
  await page.reload();
  await expect(page.getByRole("group", { name: "Tempo" })).toContainText("85");
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("group", { name: "Tempo" })).toContainText("70");
});

test("the songs with the same progression are named", async ({ page }) => {
  await page.goto("/progressions/andalusian");
  await page.getByRole("link", { name: "Greensleeves" }).click();
  await expect(page).toHaveURL(`/songs/${await songId("Greensleeves")}`);
  await page.goto("/progressions/four-chords");
  await expect(page.getByRole("heading", { name: "In your songs" })).toHaveCount(0);
});
