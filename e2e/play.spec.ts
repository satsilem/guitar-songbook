import { expect, test, type Locator, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";

const chords = (page: Page) => page.locator(".song-chord").allTextContents();
const row = async (id: string) => (await sql("SELECT * FROM songs WHERE id = $1", [id]))[0];

test("changing key moves every chord, is remembered, and never alters the song", async ({ page }, info) => {
  const id = await songId("Danny Boy");
  await sql("UPDATE songs SET play_transpose = 0, play_capo = 0 WHERE id = $1", [id]);
  const before = await row(id);
  await page.goto(`/songs/${id}`);
  const original = await chords(page);
  expect(original.slice(0, 7)).toEqual(["C", "C7", "F", "Fm", "C", "Am", "D7"]);
  await page.screenshot({ path: `.tmp/shots/play-${info.project.name}.png` });

  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Key up" }).click();
  expect((await chords(page)).slice(0, 7)).toEqual(["E", "E7", "A", "Am", "E", "C#m", "F#7"]);
  await expect(page.getByText("Sounds in E, no capo, E shapes")).toBeVisible();

  await expect.poll(async () => (await row(id)).play_transpose).toBe(4);
  await page.reload();
  expect((await chords(page))[0]).toBe("E");
  const after = await row(id);
  expect(after.body).toBe(before.body);
  expect(after.updated_at).toEqual(before.updated_at);

  for (let i = 0; i < 8; i++) await page.getByRole("button", { name: "Key up" }).click();
  expect(await chords(page)).toEqual(original);

  await page.getByRole("combobox", { name: "Key" }).selectOption("Bb");
  expect((await chords(page))[0]).toBe("Bb");
  await page.getByRole("button", { name: "Back to the original" }).click();
  expect(await chords(page)).toEqual(original);
  await expect.poll(async () => (await row(id)).play_transpose).toBe(0);
});

test("Back shows the song in the key it was left in", async ({ page }) => {
  const id = await songId("Amazing Grace");
  await page.goto(`/songs/${id}`);
  await page.getByRole("button", { name: "Key up" }).click();
  await page.getByRole("button", { name: "Key up" }).click();
  await expect.poll(async () => (await row(id)).play_transpose).toBe(2);
  await page.getByRole("link", { name: "Songs" }).click();
  await expect(page.getByRole("heading", { name: "Songs" })).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Sounds in A, no capo, A shapes")).toBeVisible();
  await page.getByRole("button", { name: "Back to the original" }).click();
  await expect.poll(async () => (await row(id)).play_transpose).toBe(0);
});

test("the capo changes the shapes and keeps the sound", async ({ page }) => {
  await page.goto(`/songs/${await songId("Silent Night")}`);
  await expect(page.getByText("Sounds in Bb, capo 3, G shapes")).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Capo down" }).click();
  await expect(page.getByText("Sounds in Bb, no capo, Bb shapes")).toBeVisible();
  expect((await chords(page)).slice(0, 2)).toEqual(["Bb", "F7"]);
  await page.getByRole("button", { name: "Back to the original" }).click();
  await expect(page.getByText("capo 3")).toBeVisible();
});

test("chords stay on their syllable at the smallest and largest text", async ({ page }, info) => {
  const id = await songId("Auld Lang Syne");
  const count = (await row(id)).body.match(/\[/g).length;
  await page.goto(`/songs/${id}`);
  await page.getByRole("button", { name: "More" }).click();
  for (const [button, size] of [["Smaller text", 16], ["Larger text", 32]] as const) {
    const control = page.getByRole("button", { name: button });
    while (await control.isEnabled()) await control.click();
    const report = await page.evaluate(() => {
      const wrong: string[] = [];
      for (const chord of document.querySelectorAll(".song-chord")) {
        const text = chord.nextElementSibling!;
        const [a, b] = [chord.getBoundingClientRect(), text.getBoundingClientRect()];
        if (Math.abs(a.left - b.left) > 0.5 || a.bottom > b.top + 0.5) wrong.push(chord.textContent!);
      }
      // A chord must not run into the next one on the same row.
      const boxes = [...document.querySelectorAll(".song-part")].map((part) => part.getBoundingClientRect());
      for (let i = 1; i < boxes.length; i++) {
        if (boxes[i].top === boxes[i - 1].top && boxes[i].left < boxes[i - 1].right - 0.5) wrong.push(`overlap ${i}`);
      }
      const page = document.documentElement;
      return {
        wrong,
        count: document.querySelectorAll(".song-chord").length,
        size: parseFloat(getComputedStyle(document.querySelector("article")!).fontSize),
        sideways: page.scrollWidth > page.clientWidth,
      };
    });
    expect(report).toEqual({ wrong: [], count, size, sideways: false });
    await page.screenshot({ path: `.tmp/shots/play-${size}-${info.project.name}.png` });
  }
  await page.reload();
  await expect(page.locator("article")).toHaveCSS("font-size", "32px");
});

test("every control is big enough for a thumb", async ({ page }) => {
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  const bigEnough = async (controls: Locator, atLeast: number) => {
    expect(await controls.count()).toBeGreaterThanOrEqual(atLeast);
    for (const control of await controls.all()) {
      const box = (await control.boundingBox())!;
      expect(box.width, await control.innerText()).toBeGreaterThanOrEqual(48);
      expect(box.height, await control.innerText()).toBeGreaterThanOrEqual(48);
    }
  };
  await bigEnough(page.locator("main a, main button, [aria-label='Play controls'] :is(button, select)"), 11);
  await page.getByRole("button", { name: "More" }).click();
  await bigEnough(page.getByRole("dialog").getByRole("button"), 4);
});

test("a chord nobody knows is shown as typed and underlined", async ({ page }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo, play_transpose)
     VALUES ('Unknown chord', '[N.C.]One [Dx7]two [G]three', 'G', 0, 2) RETURNING id`,
  );
  await page.goto(`/songs/${id}`);
  expect(await chords(page)).toEqual(["N.C.", "Dx7", "A"]);
  await expect(page.locator(".song-chord[data-unknown]")).toHaveCount(2);
  await expect(page.locator(".song-chord[data-unknown]").first()).toHaveCSS("text-decoration-line", "underline");
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("auto-scroll moves the page and stops at the end", async ({ page }) => {
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Scroll faster" }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 2000 }).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Auto-scroll" })).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.getByRole("button", { name: "Auto-scroll" })).toHaveAttribute("aria-pressed", "false");
});

test("the screen is kept awake, or the page says it is not", async ({ page }) => {
  const url = `/songs/${await songId("Danny Boy")}`;
  await page.addInitScript(() => {
    const asked: string[] = [];
    Object.assign(window, { asked });
    const wakeLock = { request: async (type: string) => {
      asked.push(type);
      const lock = Object.assign(new EventTarget(), { release: async () => {} });
      Object.assign(window, { lock });
      return lock;
    } };
    Object.defineProperty(navigator, "wakeLock", { value: wakeLock, configurable: true });
  });
  await page.goto(url);
  await expect.poll(() => page.evaluate(() => (window as unknown as { asked: string[] }).asked[0])).toBe("screen");
  await expect(page.getByText("The screen may sleep")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { lock: EventTarget }).lock.dispatchEvent(new Event("release")));
  await expect(page.getByText("The screen may sleep")).toBeVisible();

  await page.addInitScript(() => Object.defineProperty(navigator, "wakeLock", { value: undefined }));
  await page.goto(url);
  await expect(page.getByText("The screen may sleep")).toBeVisible();
});

test("a change made without a connection is saved with the next one", async ({ page, context }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo) VALUES ('Offline', '[G]One', 'G', 0) RETURNING id`,
  );
  await page.goto(`/songs/${id}`);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Key up" }).click();
  await expect(page.getByText("the last change is not saved")).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Capo up" }).click();
  await expect(page.getByText("the last change is not saved")).toBeHidden();
  const [row] = await sql("SELECT play_transpose, play_capo FROM songs WHERE id = $1", [id]);
  expect(row).toEqual({ play_transpose: 1, play_capo: 1 });
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("with my shapes kept, a capo step moves the sound, in a list only there", async ({ page }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo) VALUES ('Shapes', '[G]One [C]two', 'G', 0) RETURNING id`,
  );
  const list = await makeList("Shapes", ["Shapes"]);
  const own = async () => (await sql("SELECT to_jsonb(songs) AS row FROM songs WHERE id = $1", [id]))[0].row;
  const entry = async () => (await sql("SELECT play_transpose, play_capo FROM list_songs WHERE list_id = $1", [list]))[0];
  const before = await own();
  await page.goto(`/lists/${list}/songs/${id}`);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("switch", { name: "Capo keeps my shapes" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Capo up" }).click();
  await page.getByRole("button", { name: "Capo up" }).click();
  await expect(page.getByText("Sounds in A, capo 2, G shapes")).toBeVisible();
  await expect(page.locator(".song-chord")).toHaveText(["G", "C"]);
  await expect.poll(entry).toEqual({ play_transpose: 2, play_capo: 2 });
  expect(await own()).toEqual(before);
  // The device remembers it, and at the nut there is nothing to take off.
  await page.goto(`/songs/${id}`);
  await expect(page.getByRole("button", { name: "Capo down" })).toBeDisabled();
  await page.getByRole("button", { name: "Capo up" }).click();
  await expect(page.getByText("Sounds in Ab, capo 1, G shapes")).toBeVisible();
  await page.getByRole("button", { name: "Capo down" }).click();
  await expect(page.getByText("Sounds in G, no capo, G shapes")).toBeVisible();
  await sql("DELETE FROM lists WHERE id = $1", [list]);
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});
