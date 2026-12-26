import { expect, test, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";

const lit = (page: Page) =>
  page.getByTestId("beat").evaluate((dots) => [...dots.querySelectorAll("span")].findIndex((dot) => dot.hasAttribute("data-lit")));
const beat = (page: Page) => page.getByRole("button", { name: "Beat", exact: true });

type Click = { at: number; pitch: number; takenBack: boolean };

/** Notes each audio context, with whether it was made inside a tap, and each click. */
async function watchAudio(page: Page) {
  await page.addInitScript(() => {
    const seen = { made: [] as boolean[], clicks: [] as Click[] };
    Object.assign(window, { seen });
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor() {
        super();
        seen.made.push(navigator.userActivation.isActive);
      }
      createOscillator() {
        const tone = super.createOscillator();
        const start = tone.start.bind(tone);
        tone.start = (at = 0) => {
          const click = { at: performance.now() / 1000 + at - this.currentTime, pitch: tone.frequency.value, takenBack: false };
          seen.clicks.push(click);
          start(at);
          const stop = tone.stop.bind(tone);
          tone.stop = (when) => {
            if (when === undefined) click.takenBack = true;
            stop(when);
          };
        };
        return tone;
      }
    };
  });
}
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: { made: boolean[]; clicks: Click[] } }).seen);

test("the dots keep the song's time, also with the bar hidden and while scrolling", async ({ page }, info) => {
  await watchAudio(page);
  await page.clock.install();
  await page.goto(`/songs/${await songId("Amazing Grace")}`);
  const [{ tempo_bpm }] = await sql("SELECT tempo_bpm FROM songs WHERE title = 'Amazing Grace'");
  const each = 60_000 / tempo_bpm;
  await page.clock.pauseAt(Date.now() + 3_600_000);
  await beat(page).click();
  await expect(page.getByTestId("beat").locator("span")).toHaveCount(3);
  await page.getByRole("button", { name: "Scroll faster" }).click();
  await page.locator(".song-text", { hasText: /\S/ }).nth(3).tap();
  await expect(page.getByRole("group", { name: "Play controls" })).toBeHidden();
  await page.screenshot({ path: `.tmp/shots/beat-${info.project.name}.png` });

  expect(await lit(page)).toBe(0);
  await page.clock.runFor(each / 2);
  for (let n = 1; n <= 7; n++) {
    await page.clock.runFor(each);
    expect(await lit(page), `beat ${n}`).toBe(n % 3);
  }
  // A minute and a half later it is still on the beat.
  await page.clock.runFor(each * 120);
  expect(await lit(page)).toBe(127 % 3);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect((await seen(page)).made).toEqual([]);
});

test("a song without a tempo runs at 80, and a change is kept for this song only", async ({ page }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo) VALUES ('No tempo', '[G]One', 'G', 0) RETURNING id`,
  );
  await page.clock.install();
  await page.goto(`/songs/${id}`);
  await page.clock.pauseAt(Date.now() + 3_600_000);
  await beat(page).click();
  await expect(page.getByTestId("beat").locator("span")).toHaveCount(4);
  await page.clock.runFor(700);
  expect(await lit(page)).toBe(0);
  await page.clock.runFor(100);
  expect(await lit(page)).toBe(1);

  await page.getByRole("button", { name: "More" }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Slower beat" }).click();
  await page.clock.resume();
  await expect.poll(async () => (await sql("SELECT play_tempo FROM songs WHERE id = $1", [id]))[0].play_tempo).toBe(60);
  expect((await sql("SELECT tempo_bpm FROM songs WHERE id = $1", [id]))[0].tempo_bpm).toBeNull();
  await page.reload();
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("group", { name: "Tempo" })).toContainText("60");

  // A new tempo for the song itself takes over from the practice tempo.
  await page.goto(`/songs/${id}/edit`);
  await page.getByLabel("Tempo (bpm)").fill("100");
  await page.getByRole("button", { name: "Save song" }).click();
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("group", { name: "Tempo" })).toContainText("100");
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("the sound starts inside a tap and clicks evenly", async ({ page }) => {
  await watchAudio(page);
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo, tempo_bpm) VALUES ('Loud', '[G]One', 'G', 0, 240) RETURNING id`,
  );
  await page.goto(`/songs/${id}`);
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByText("A phone on silent")).toHaveCount(0);
  await page.getByRole("switch", { name: "Beat sound" }).click();
  await expect(page.getByText("A phone on silent mutes it.")).toBeVisible();
  await page.reload();
  expect((await seen(page)).made).toEqual([]);
  await beat(page).click();
  await expect.poll(async () => (await seen(page)).clicks.length).toBeGreaterThanOrEqual(9);
  await beat(page).click();
  const { made, clicks } = await seen(page);
  expect(made).toEqual([true]);
  // 240 bpm is a click every quarter of a second, counted from the first one.
  clicks.forEach(({ at }, n) => expect(Math.abs(at - clicks[0].at - n / 4), `click ${n}`).toBeLessThan(0.04));
  // The bar starts on its first beat, which sounds higher.
  expect(clicks.slice(0, 5).map(({ pitch }) => pitch)).toEqual([1500, 1000, 1000, 1000, 1500]);
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("a new tempo never clicks a beat twice, and Beat off is silent at once", async ({ page }) => {
  await watchAudio(page);
  await page.addInitScript(() => localStorage.setItem("gsa-beat-sound", "on"));
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo, tempo_bpm) VALUES ('Faster', '[G]One', 'G', 0, 240) RETURNING id`,
  );
  await page.goto(`/songs/${id}`);
  await beat(page).click();
  await page.getByRole("button", { name: "More" }).click();
  for (let i = 0; i < 12; i++) {
    await page.getByRole("button", { name: "Faster beat" }).click();
    await page.waitForTimeout(90);
  }
  await page.getByRole("button", { name: "Close" }).click();
  await beat(page).click();
  const off = await page.evaluate(() => performance.now() / 1000);
  const { clicks } = await seen(page);
  expect(clicks.some(({ takenBack }) => takenBack)).toBe(true);
  const heard = clicks.filter(({ takenBack }) => !takenBack);
  expect(heard.length).toBeGreaterThan(5);
  // The fastest tempo here, 300, is a click every 0.2 seconds.
  heard.slice(1).forEach(({ at }, n) => expect(at - heard[n].at, `gap ${n}`).toBeGreaterThan(0.15));
  // And the bar is still counted in four.
  expect(heard.map(({ pitch }) => pitch)).toEqual(heard.map((_, n) => (n % 4 ? 1000 : 1500)));
  expect(heard.at(-1)!.at).toBeLessThan(off + 0.02);
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

/** Real taps come a little uneven, so their times are given here, in milliseconds. */
const tapAt = (page: Page, times: number[]) =>
  page.getByRole("button", { name: "Tap", exact: true }).evaluate((button, times) => {
    for (const at of times) {
      const tap = new MouseEvent("click", { bubbles: true });
      Object.defineProperty(tap, "timeStamp", { value: at });
      button.dispatchEvent(tap);
    }
  }, times);

test("taps set the beat, and Keep makes it the song's tempo everywhere", async ({ page, context }, info) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo) VALUES ('Tapped', '[G]One', 'G', 0) RETURNING id`,
  );
  const list = await makeList("Tapped", ["Tapped"]);
  await sql("UPDATE list_songs SET play_tempo = 90, play_transpose = 2 WHERE list_id = $1", [list]);
  const row = async () => (await sql("SELECT tempo_bpm, play_tempo, updated_at::text AS at FROM songs WHERE id = $1", [id]))[0];
  const before = await row();
  await page.goto(`/songs/${id}`);
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("button", { name: "Keep 80" })).toBeVisible();
  await tapAt(page, [1000, 1500, 2000, 2500]);
  await expect(page.getByRole("group", { name: "Tempo" })).toContainText("120");
  await expect.poll(row).toEqual({ ...before, play_tempo: 120 });
  await page.screenshot({ path: `.tmp/shots/tap-${info.project.name}.png` });

  await context.setOffline(true);
  await page.getByRole("button", { name: "Keep 120" }).click();
  await expect(page.getByText("No connection: the tempo is not kept.")).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Keep 120" }).click();
  await expect(page.getByText("The song's tempo is 120.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Keep/ })).toHaveCount(0);
  await expect.poll(async () => (await row()).play_tempo).toBeNull();
  const after = await row();
  expect(after.tempo_bpm).toBe(120);
  expect(after.at > before.at).toBe(true);
  expect(await sql("SELECT play_tempo, play_transpose FROM list_songs WHERE list_id = $1", [list])).toEqual([{ play_tempo: null, play_transpose: 2 }]);
  await page.reload();
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("group", { name: "Tempo" })).toContainText("120");
  await sql("DELETE FROM lists WHERE id = $1", [list]);
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});

test("the Tap button works under a finger", async ({ page }) => {
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await page.getByRole("button", { name: "More" }).click();
  for (let i = 0; i < 5; i++) {
    await page.getByRole("button", { name: "Tap", exact: true }).tap();
    await page.waitForTimeout(350);
  }
  await expect.poll(async () => (await sql("SELECT play_tempo FROM songs WHERE title = 'Danny Boy'"))[0].play_tempo).toBeGreaterThan(90);
  await sql("UPDATE songs SET play_tempo = NULL WHERE title = 'Danny Boy'");
});

test("what is tapped counts at once, and leaves a key changed meanwhile alone", async ({ page }) => {
  const [{ id }] = await sql(
    `INSERT INTO songs (title, body, original_key, play_capo) VALUES ('Tapped at once', '[G]One', 'G', 0) RETURNING id`,
  );
  const row = async () => (await sql("SELECT tempo_bpm, play_tempo, play_transpose FROM songs WHERE id = $1", [id]))[0];
  const more = () => page.getByRole("button", { name: "More" }).click();
  await page.goto(`/songs/${id}`);
  await more();
  await tapAt(page, [1000, 1500, 2000]);
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Key up" }).click();
  await expect.poll(row).toEqual({ tempo_bpm: null, play_tempo: 120, play_transpose: 1 });
  await expect(page.getByText("Sounds in Ab, no capo, Ab shapes")).toBeVisible();

  // Keep takes the tempo on screen, before the taps have settled.
  await more();
  await tapAt(page, [1000, 1600, 2200]);
  await page.getByRole("button", { name: "Keep 100" }).click();
  await expect(page.getByText("The song's tempo is 100.")).toBeVisible();
  await page.waitForTimeout(1200);
  expect(await row()).toEqual({ tempo_bpm: 100, play_tempo: null, play_transpose: 1 });

  // Leaving within the second keeps it too.
  await tapAt(page, [1000, 1400, 1800]);
  await page.getByRole("link", { name: "Print page" }).click();
  await expect(page).toHaveURL(/print/);
  await expect.poll(row).toEqual({ tempo_bpm: 100, play_tempo: 150, play_transpose: 1 });
  await sql("DELETE FROM songs WHERE id = $1", [id]);
});
