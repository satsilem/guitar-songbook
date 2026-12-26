import { expect, test, type Page } from "@playwright/test";
import { makeList, songId, sql } from "./db.ts";
import { pdfWords, type Word } from "./pdf.ts";

// What really lands on A4, read back from the PDF. In points: 15 mm is 42.5, the sheet 595 wide.
const LEFT = 42;
const RIGHT = 553;
const LINES = 120;
const LONG = "w".repeat(140);

test.beforeAll(async () => {
  const lines = Array.from({ length: LINES }, (_, i) => `${i % 4 ? "" : `{start_of_verse: Part${i / 4}}\n`}[G]line${i} made up [C]end${i}${i % 4 === 3 ? "\n{end_of_verse}\n" : ""}`);
  const add = (title: string, body: string) => sql("INSERT INTO songs (title, body, original_key, play_capo) VALUES ($1, $2, 'G', 0)", [title, body]);
  await add("Proof", lines.join("\n"));
  await add("Proof wide", `[G]Before\n[G]${LONG}\n[C]after ${"many plain words ".repeat(12)}`);
  await add("Proof run", "[Am7][Dm7][G7][Cmaj7]".repeat(6));
  await add("Proof plain", "Only words here\nand no chords");
});
test.afterAll(async () => {
  await sql("DELETE FROM songs WHERE title LIKE 'Proof%'");
  await sql("TRUNCATE lists CASCADE");
});

const print = async (page: Page, name: string) => pdfWords(await page.pdf({ preferCSSPageSize: true }), name);

/** The numbered lines that are not in one piece, and the labels that stand alone at the foot of a page. */
function broken(words: Word[]) {
  const find = (text: string) => words.find((word) => word.text === text)!;
  const split = Array.from({ length: LINES }, (_, i) => i).filter((i) => {
    const line = find(`line${i}`);
    // Its chords are the ones right above it: G over the start.
    return !words.some(({ text, page, x, y }) => text === "G" && page === line.page && Math.abs(x - line.x) < 1 && line.y - y > 5 && line.y - y < 25);
  });
  const stranded = Array.from({ length: LINES / 4 }, (_, i) => i).filter((i) => {
    const [label, line] = [find(`Part${i}`), find(`line${i * 4}`)];
    return label.page !== line.page || Math.abs(label.x - line.x) > 1 || label.y > line.y; // or in another column
  });
  return { split, stranded };
}

test("no line and no label breaks over two pages, and the pages are numbered", async ({ page }) => {
  await page.goto(`/songs/${await songId("Proof")}/print`);
  await expect(page).toHaveTitle("Proof");
  const words = await print(page, "long");
  const pages = words.at(-1)!.page;
  expect(pages).toBeGreaterThan(3);
  expect(broken(words)).toEqual({ split: [], stranded: [] });
  for (let n = 1; n <= pages; n++) {
    const last = words.filter((word) => word.page === n).slice(-3).map(({ text }) => text);
    expect(last).toEqual([String(n), "/", String(pages)]);
  }
  expect(words.every(({ x, right }) => x > LEFT && right < RIGHT)).toBe(true);
  expect(words.map(({ text }) => text)).not.toContain("Back");

  // The check itself can see a broken line.
  let seen = 0;
  for (const size of [12, 12.5, 13, 13.5]) {
    await page.addStyleTag({ content: `.paper { font-size: ${size}pt } .paper :is(.song-line, h2) { break-inside: auto !important; break-after: auto !important } .paper .song-line { orphans: 1; widows: 1 }` });
    const { split, stranded } = broken(await print(page, "control"));
    seen += split.length + stranded.length;
  }
  expect(seen).toBeGreaterThan(0);
});

test("two columns stand side by side and stay whole", async ({ page }) => {
  await page.goto(`/songs/${await songId("Proof")}/print?columns=2`);
  const words = await print(page, "two-columns");
  expect(broken(words)).toEqual({ split: [], stranded: [] });
  const first = words.filter(({ page: n, text }) => n === 1 && /^line\d+$/.test(text));
  expect(new Set(first.map(({ x }) => Math.round(x))).size).toBe(2);
  expect(first.length).toBeGreaterThan(25);
});

test("each song of a list starts a page", async ({ page }) => {
  const seeds = ["Greensleeves", "Danny Boy", "Silent Night", "Amazing Grace", "Auld Lang Syne"];
  await page.goto(`/lists/${await makeList("Proof list", seeds)}/print`);
  await expect(page).toHaveTitle("Proof list");
  const words = await print(page, "list");
  const starts = seeds.map((_, i) => {
    // "Proof list · 3 of 5"
    const at = words.findIndex((word, w) => word.text === String(i + 1) && words[w + 1]?.text === "of" && words[w + 2]?.text === "5");
    expect(words[at - 3]).toMatchObject({ text: "Proof" });
    expect(words.filter((word) => word.page === words[at].page)[0]).toBe(words[at - 3]);
    return words[at].page;
  });
  expect(starts).toEqual([...new Set(starts)].sort((a, b) => a - b));
  expect(starts[0]).toBe(1);
});

test("a word wider than the sheet breaks at its edge, and a song without chords prints", async ({ page }) => {
  await page.goto(`/songs/${await songId("Proof wide")}/print`);
  const words = await print(page, "wide-word");
  expect(words.filter(({ text }) => /^w+$/.test(text)).map(({ text }) => text).join("")).toBe(LONG);
  expect(words.every(({ right }) => right < RIGHT)).toBe(true);
  expect(words.filter(({ text }) => text === "many")).toHaveLength(12); // the other words are whole

  // Chords typed without spaces go on to the next row, each in one piece and none over another.
  await page.goto(`/songs/${await songId("Proof run")}/print?columns=2&diagrams=0`);
  const run = (await print(page, "chord-run")).filter(({ y }) => y > 90 && y < 780);
  expect(run.map(({ text }) => text).join("")).toBe("Am7Dm7G7Cmaj7".repeat(6));
  expect(new Set(run.map(({ y }) => y)).size).toBeLessThan(8);

  await page.goto(`/songs/${await songId("Proof plain")}/print`);
  expect((await print(page, "no-chords")).map(({ text }) => text).join(" ")).toContain("Only words here and no chords");
});
