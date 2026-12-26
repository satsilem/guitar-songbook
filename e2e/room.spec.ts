import { expect, test, type Page } from "@playwright/test";
import { songId, sql } from "./db.ts";
import { pageSeconds } from "../src/lib/paging.ts";

const bar = (page: Page) => page.getByRole("group", { name: "Play controls" });
const lyric = (page: Page) => page.locator(".song-text", { hasText: /\S/ }).nth(3);
const box = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main")!;
    const style = getComputedStyle(main);
    return {
      left: main.scrollLeft,
      width: main.clientWidth,
      pages: main.scrollWidth / main.clientWidth,
      columnHeight: main.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      down: main.scrollHeight > main.clientHeight || document.documentElement.scrollHeight > window.innerHeight,
    };
  });

/** A song of three pages or more on the wide screen, with lesson notes. */
async function longSong(title: string): Promise<string> {
  const lines = Array.from({ length: 70 }, (_, i) => `[G]Line ${i} of a [C]long song`).join("\n");
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo, notes)
     VALUES ($1, $2, 'G', 0, 'Slow down here') RETURNING id`,
    [title, lines],
  );
  return id;
}

test("a tap hides the bar and a scroll does not", async ({ page }, info) => {
  const id = await longSong(`Long ${info.project.name}`);
  await page.goto(`/songs/${id}`);
  await expect(bar(page)).toBeVisible();

  const view = page.viewportSize()!;
  const touch = await page.context().newCDPSession(page);
  const sideways = info.project.name === "wide";
  const at = (moved: number) => [{ x: view.width / 2 - (sideways ? moved : 0), y: view.height / 2 - (sideways ? 0 : moved) }];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let moved = 30; moved <= 300; moved += 30) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(moved) });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => (sideways ? (await box(page)).left : page.evaluate(() => window.scrollY))).toBeGreaterThan(100);
  await expect(bar(page)).toBeVisible();
  await page.reload();

  await lyric(page).tap();
  await expect(bar(page)).toBeHidden();
  for (const name of ["Controls", "Auto-scroll"]) {
    const size = (await page.getByRole("button", { name }).boundingBox())!;
    expect(Math.min(size.width, size.height), name).toBeGreaterThanOrEqual(48);
  }
  await page.screenshot({ path: `.tmp/shots/hidden-${info.project.name}.png` });
  await lyric(page).tap();
  await expect(bar(page)).toBeVisible();

  // In two columns the notes close the last page.
  await page.evaluate(() => document.querySelector("main")!.scrollTo({ left: 1e6, behavior: "instant" }));
  await page.getByText("Lesson notes").tap();
  await expect(page.getByText("Slow down here")).toBeVisible();
  await expect(bar(page)).toBeVisible();
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("the keyboard hides and shows the bar and never loses its place", async ({ page }) => {
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await page.getByRole("button", { name: "More" }).press("Enter");
  await page.getByRole("button", { name: "Hide controls" }).press("Enter");
  await expect(bar(page)).toBeHidden();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "Controls", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(bar(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "More" })).toBeFocused();
});

test("a tap outside the sheet closes it", async ({ page }) => {
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("dialog", { name: "More" })).toBeVisible();
  await page.touchscreen.tap(20, 20);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(bar(page)).toBeVisible();
});

test("two columns are offered where they fit, and the choice is kept", async ({ page }, info) => {
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await page.getByRole("button", { name: "More" }).click();
  const choice = page.getByRole("switch", { name: "Two columns" });
  if (info.project.name === "phone") return expect(choice).toHaveCount(0);

  const first = info.project.name === "wide";
  await expect(choice).toHaveAttribute("aria-checked", String(first));
  await choice.click();
  await expect(choice).toHaveAttribute("aria-checked", String(!first));
  await page.reload();
  await expect(page.locator("main.song-pages")).toHaveCount(first ? 0 : 1);
});

test("auto-scroll turns a two-column page", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "one column only");
  const id = await longSong(`Pages ${info.project.name}`);
  await page.addInitScript(() => localStorage.setItem("gsa-columns", "on"));
  await page.clock.install();
  await page.goto(`/songs/${id}`);
  await expect.poll(async () => (await box(page)).pages).toBeGreaterThanOrEqual(2);
  const { width, pages, columnHeight, down } = await box(page);
  expect(Number.isInteger(pages)).toBe(true);
  expect(down).toBe(false);
  await page.screenshot({ path: `.tmp/shots/pages-${info.project.name}.png` });

  // The title opens the first column, the lesson notes close the last one.
  const left = (text: string) => page.getByText(text).first().evaluate((e) => e.getBoundingClientRect().left);
  expect(await left(`Pages ${info.project.name}`)).toBeLessThan(width / 2);
  expect(await left("Lesson notes")).toBeGreaterThan(width * (pages - 1));

  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Scroll faster" }).click();
  const scrolling = page.getByRole("button", { name: "Auto-scroll" });
  const turn = pageSeconds(columnHeight, 5) * 1000;
  await page.clock.runFor(turn - 1500);
  expect((await box(page)).left).toBe(0);
  await page.clock.runFor(3000);
  expect((await box(page)).left).toBe(width);
  for (let i = 1; i < pages; i++) {
    await expect(scrolling).toHaveAttribute("aria-pressed", "true");
    await page.clock.runFor(turn + 500);
  }
  expect((await box(page)).left).toBe(width * (pages - 1));
  await expect(scrolling).toHaveAttribute("aria-pressed", "false");

  // A new text size leaves whole pages, and the keys turn them.
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Larger text" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.clock.runFor(500);
  const after = await box(page);
  expect(after.left % width).toBe(0);
  expect(Number.isInteger(after.pages)).toBe(true);
  await page.evaluate(() => document.querySelector("main")!.scrollTo({ left: 0, behavior: "instant" }));
  await page.keyboard.press("ArrowRight");
  expect((await box(page)).left).toBe(width);
  await page.keyboard.press("ArrowLeft");
  expect((await box(page)).left).toBe(0);
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("the beat covers no words or chords of a two-column page", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "one column only");
  const id = await longSong(`Beat ${info.project.name}`);
  await page.addInitScript(() => localStorage.setItem("gsa-columns", "on"));
  await page.goto(`/songs/${id}`);
  await page.getByRole("button", { name: "Beat", exact: true }).click();
  await expect(page.getByTestId("beat")).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/beat-columns-${info.project.name}.png` });
  for (const key of ["", "ArrowRight"]) {
    if (key) await page.keyboard.press(key);
    const covered = await page.evaluate(() => {
      const dots = document.querySelector("[data-testid=beat] > div")!.getBoundingClientRect();
      return [...document.querySelectorAll("main :is(.song-chord, .song-text, h1, h2, a, p)")].filter((e) =>
        [...e.getClientRects()].some((r) => r.width > 0 && r.left < dots.right && r.right > dots.left && r.top < dots.bottom && r.bottom > dots.top),
      ).length;
    });
    expect(covered).toBe(0);
  }
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});
