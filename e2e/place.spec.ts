import { expect, test, type Page } from "@playwright/test";
import { songId, sql } from "./db.ts";

// Made-up words. The chart comes first, as in the songs from the lessons.
const CHART = "{start_of_verse: Intro}\n[G] [D] [Am]\n{end_of_verse}\n\n";
const WORDS = "{start_of_verse: Lyrics}\nHumming la\nΚαλημέρα kettle\n{end_of_verse}";
const BODY = CHART + WORDS;

/** A song of this test only, with the placing screen open. */
async function place(page: Page, title: string, body = BODY) {
  await sql("DELETE FROM songs WHERE title = $1", [title]);
  await sql("INSERT INTO songs (title, body, original_key, play_capo) VALUES ($1, $2, 'G', 0)", [title, body]);
  await page.goto(`/songs/${await songId(title)}/edit`);
  await open(page);
}
const open = async (page: Page) => {
  await page.getByRole("button", { name: "Place chords" }).click();
  await expect(screen(page)).toBeVisible();
};
const screen = (page: Page) => page.getByRole("dialog", { name: "Place chords" });
const press = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true }).click();
/** A piece of a word; "Chord Am" is a chord in the song. */
const piece = (page: Page, name: string) => page.locator(".place-song").getByRole("button", { name, exact: true });
const bar = (page: Page, name: string) => page.locator(".place-bar").getByRole("button", { name, exact: true });
const text = (page: Page) => page.locator("textarea[name=body]");
const status = (page: Page) => screen(page).getByRole("status");
const md5 = async (title: string) => (await sql("SELECT md5(body) AS body FROM songs WHERE title = $1", [title]))[0].body;
const clean = (title: string) => sql("DELETE FROM songs WHERE title = $1", [title]);

test("a tap on a syllable puts the chosen chord there, and Save stores it", async ({ page }, info) => {
  const title = `Placed ${info.project.name}`;
  await place(page, title);
  const before = await md5(title);
  await expect(page.locator(".place-bar button")).toHaveText(["G", "D", "Am"]);

  await piece(page, "mming").click();
  await expect(status(page)).toHaveText("Choose a chord first.");
  await bar(page, "Am").click();
  await expect(bar(page, "Am")).toHaveAttribute("aria-pressed", "true");
  await piece(page, "mming").click();
  await expect(status(page)).toHaveText("Am is placed.");
  await piece(page, "μέ").click(); // still chosen: one tap
  await piece(page, "End of the line").nth(1).click();
  await piece(page, "End of the line").first().click();
  await expect(text(page)).toHaveValue(
    "{start_of_verse: Intro}\n[G] [D] [Am] [Am]\n{end_of_verse}\n\n{start_of_verse: Lyrics}\nHu[Am]mming la[Am]\nΚαλη[Am]μέρα kettle\n{end_of_verse}",
  );
  await page.screenshot({ path: `.tmp/shots/place-${info.project.name}.png` });
  expect(await md5(title)).toBe(before);

  await press(page, "Done");
  await expect(screen(page)).toBeHidden();
  expect(await md5(title)).toBe(before);
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.locator(".song-part", { hasText: "mming" }).locator(".song-chord")).toHaveText("Am");
  await clean(title);
});

test("a new song takes chords too, and its key is guessed from the first", async ({ page }) => {
  await page.goto("/songs/new");
  await expect(page.getByRole("button", { name: "Place chords" })).toBeDisabled();
  await text(page).fill("Humming la");
  await open(page);
  await press(page, "Other");
  await page.getByLabel("Another chord").fill("Dm");
  await press(page, "Add");
  await piece(page, "Hu").click();
  await press(page, "Done");
  await expect(text(page)).toHaveValue("[Dm]Humming la");
  await expect(page.getByLabel("Key of these chords")).toHaveValue("Dm");
});

test("a chosen chord is moved, renamed and removed, and Undo goes back to the start", async ({ page }, info) => {
  const title = `Changed ${info.project.name}`;
  await place(page, title, "[G]Humming [Dx7]la");
  await expect(bar(page, "Dx7")).toHaveAttribute("data-unknown", "");
  await piece(page, "Chord G").click();
  await expect(piece(page, "Chord G")).toHaveAttribute("aria-pressed", "true");
  await press(page, "Move left");
  await expect(status(page)).toHaveText("G is at the start of its line.");
  await press(page, "Move right");
  await press(page, "Move right");
  await expect(text(page)).toHaveValue("Hu[G]mming [Dx7]la");
  await press(page, "Move left");
  await expect(text(page)).toHaveValue("H[G]umming [Dx7]la");

  await press(page, "Other");
  const field = page.getByLabel("Another chord");
  await field.fill("xyz");
  await field.press("Enter");
  await expect(status(page)).toHaveText("xyz is not a chord the app knows.");
  await field.fill("Β♭");
  await field.press("Enter");
  await expect(field).toHaveCount(0);
  await expect(page.locator(".place-bar button")).toHaveText(["G", "Dx7", "Bb"]);
  await press(page, "Make it Bb");
  await expect(text(page)).toHaveValue("H[Bb]umming [Dx7]la");
  await page.screenshot({ path: `.tmp/shots/place-selected-${info.project.name}.png` });
  await press(page, "Remove");
  await expect(text(page)).toHaveValue("Humming [Dx7]la");
  await expect(screen(page).getByRole("button", { name: "Remove" })).toHaveCount(0);

  const undo = screen(page).getByRole("button", { name: "Undo" });
  for (let i = 0; i < 5; i++) await undo.click();
  await expect(text(page)).toHaveValue("[G]Humming [Dx7]la");
  await expect(undo).toHaveAttribute("aria-disabled", "true");
  await clean(title);
});

test("the Undo of Find lyrics comes back when the placed chords are undone", async ({ page }, info) => {
  await page.goto("/songs/new");
  await page.getByLabel("Title").fill(`Both ${info.project.name}`);
  await page.getByRole("button", { name: "Find lyrics" }).click();
  await page.getByRole("button", { name: /The Spoons/ }).click();
  const undo = page.locator("main").getByRole("button", { name: "Undo", includeHidden: true });
  await expect(undo).toHaveCount(1);
  await open(page);
  await press(page, "Other");
  await press(page, "N.C., no chord");
  await piece(page, "ttle").first().click();
  await expect(undo).toHaveCount(0);
  await press(page, "Undo");
  await expect(undo).toHaveCount(1);
});

test("Back closes the screen and keeps the form", async ({ page }, info) => {
  const title = `Left ${info.project.name}`;
  await place(page, title);
  await press(page, "Done");
  await expect(screen(page)).toBeHidden();
  const address = page.url();
  const posts: string[] = [];
  page.on("request", (request) => request.method() === "POST" && posts.push(request.url()));
  let loads = 0;
  page.on("load", () => loads++);
  await page.getByLabel("Title").fill(`${title} two`);

  const twice = (name: string) => page.evaluate((name) => {
    const done = [...document.querySelectorAll<HTMLElement>("dialog[open] button")].find((one) => one.textContent === name)!;
    done.click();
    done.click();
  }, name);
  const ways = [() => page.goBack(), () => twice("Done"), () => page.keyboard.press("Escape").then(() => page.keyboard.press("Escape")), () => page.goBack()];
  for (const [i, close] of ways.entries()) {
    await open(page);
    await bar(page, "Am").click();
    await piece(page, ["Hu", "mming", "la", "Κα"][i]).click();
    await close();
    await expect(screen(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Place chords" })).toBeFocused();
    expect(page.url()).toBe(address);
    await expect(page.getByLabel("Title")).toHaveValue(`${title} two`);
  }
  await expect(text(page)).toHaveValue(/\n\[Am\]Hu\[Am\]mming \[Am\]la\n\[Am\]Καλημέρα/);
  await open(page);
  await press(page, "Other");
  await page.getByLabel("Another chord").press("Enter");
  await press(page, "Done");
  await expect(screen(page)).toBeHidden();
  expect(posts).toEqual([]);
  expect(loads).toBe(0);

  await page.goBack(); // no entry is left over
  await expect(page.getByRole("button", { name: "Place chords" })).toHaveCount(0);
  await clean(title);
});

test("each step is said, also when it is the same as the last, and the chart follows the song", async ({ page }, info) => {
  const title = `Said ${info.project.name}`;
  await place(page, title, `${BODY}`);
  await bar(page, "Am").click();
  await piece(page, "Hu").click();
  await expect(status(page)).toHaveText("Am is placed.");
  const said = await status(page).locator("span").elementHandle();
  await piece(page, "mming").click();
  await expect(status(page)).toHaveText("Am is placed.");
  expect(await said!.evaluate((one) => one.isConnected)).toBe(false); // new text for a screen reader

  const chart = page.locator(".place-chart section");
  await expect(chart.locator("p > span")).toHaveText(["G", "D", "Am"]);
  await piece(page, "Chord D").click();
  await press(page, "Remove");
  await expect(chart.locator("p > span")).toHaveText(["G", "Am"]);
  await clean(title);
});

test("while a song is being saved, chords cannot be placed", async ({ page }, info) => {
  const title = `Saving ${info.project.name}`;
  await place(page, title);
  await press(page, "Done");
  await expect(screen(page)).toBeHidden();
  let send = () => {};
  const held = new Promise<void>((done) => (send = done));
  await page.route(/\/edit/, async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Save song" }).click();
  await expect(page.getByRole("button", { name: "Saving" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Place chords" })).toBeDisabled();
  send();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await clean(title);
});

test("the keyboard alone is enough", async ({ page }, info) => {
  const title = `Keys ${info.project.name}`;
  await place(page, title, "[G]Humming la\nHum");
  const song = page.locator(".place-song");
  await expect(song).toBeFocused();
  const keys = async (...names: string[]) => {
    for (const name of names) await page.keyboard.press(name);
  };
  await keys("Tab");
  await expect(bar(page, "G")).toBeFocused();
  await keys("Enter", "Shift+Tab");
  await expect(song).toBeFocused();
  await keys("ArrowRight", "ArrowRight", "ArrowRight", "Enter");
  await expect(text(page)).toHaveValue("[G]Hu[G]mming la\nHum");
  await expect(song).toBeFocused();
  expect(await song.evaluate((box) => document.getElementById(box.getAttribute("aria-activedescendant")!)?.textContent)).toBe("G");
  await keys("ArrowDown", "End", "Enter");
  await expect(text(page)).toHaveValue("[G]Hu[G]mming la\nHum[G]");
  await keys("Tab", "Enter");
  await expect(text(page)).toHaveValue("[G]Hu[G]mming la\nHu[G]m");

  // A button or field that goes away gives the focus back to the song.
  const other = screen(page).getByRole("button", { name: "Other" });
  await other.focus();
  await keys("Enter");
  await page.keyboard.type("Am");
  await keys("Enter");
  await expect(song).toBeFocused();
  await screen(page).getByRole("button", { name: "Make it Am" }).focus();
  await keys("Enter");
  await expect(song).toBeFocused();
  await expect(text(page)).toHaveValue("[G]Hu[G]mming la\nHu[Am]m");
  await other.focus();
  await keys("Enter");
  await page.keyboard.type("Am"); // already chosen: the field closes all the same
  await keys("Enter");
  await expect(page.getByLabel("Another chord")).toHaveCount(0);
  await keys("Escape");
  await expect(screen(page)).toBeHidden();
  await clean(title);
});

test("the chart stays in sight and everything is big enough to tap", async ({ page }, info) => {
  const title = `Sizes ${info.project.name}`;
  const chords = ["C", "Dm", "Em", "F", "G", "Am", "Bdim", "C7", "D7", "E7", "F7", "G7", "A7", "B7", "Cm", "D", "E", "A", "B"];
  await place(page, title, `{start_of_verse: Intro}\n${chords.map((chord) => `[${chord}]`).join(" ")}\n{end_of_verse}\n\n${WORDS.replace("Humming", "[Am]a [G]Humming")}`);
  const { width, height } = page.viewportSize()!;
  const chart = page.locator(".place-chart");
  const song = page.locator(".place-song");
  const [chartBox, songBox] = [(await chart.boundingBox())!, (await song.boundingBox())!];
  await expect(chart.getByText("Bdim")).toBeVisible();
  if (width < 768) {
    expect(chartBox.height).toBeLessThanOrEqual(height * 0.3 + 1);
    expect(chartBox.y + chartBox.height).toBeLessThanOrEqual(songBox.y + 1);
    await chart.getByText("Chords of the song").click();
    expect((await song.boundingBox())!.height).toBeGreaterThan(songBox.height);
  } else {
    expect(chartBox.x + chartBox.width).toBeLessThanOrEqual(songBox.x + 1);
  }
  await expect(page.locator(".place-bar button")).toHaveCount(19);
  const small = (css: string, w: number, h: number) =>
    page.locator(css).evaluateAll((all, [w, h]) => all.filter((one) => one.getBoundingClientRect().width < w || one.getBoundingClientRect().height < h).map((one) => one.textContent), [w, h]);
  expect(await small("[data-at]", 24, 44)).toEqual([]);
  expect(await small("dialog[open] button", 48, 48)).toEqual([]);
  const wide = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector("dialog[open]")!.scrollWidth, document.querySelector(".place-song")!.scrollWidth));
  expect(await wide()).toBeLessThanOrEqual(width);
  await clean(title);
});

test("in a very long song a tap draws only the line it changes", async ({ page }, info) => {
  const title = `Long ${info.project.name}`;
  await place(page, title, `[G]\n\n${Array(640).fill("Humming la the kettle hums la la").join("\n")}`);
  await bar(page, "G").click();
  await piece(page, "mming").nth(2).click();
  const changed = await page.evaluate(async () => {
    const lines = new Set<Element>();
    const watch = new MutationObserver((all) => all.forEach(({ target }) => {
      const line = (target instanceof Element ? target : target.parentElement)?.closest(".place-line");
      if (line) lines.add(line);
    }));
    watch.observe(document.querySelector(".place-song")!, { subtree: true, childList: true, characterData: true, attributes: true });
    document.querySelectorAll<HTMLElement>(".place-line")[6].querySelector<HTMLElement>("[data-at='2']")!.click();
    await new Promise((done) => setTimeout(done, 500));
    return lines.size;
  });
  expect(changed).toBeGreaterThan(0);
  expect(changed).toBeLessThanOrEqual(2);
  await expect(text(page)).toHaveValue(/Hu\[G\]mming/);
  await clean(title);
});
