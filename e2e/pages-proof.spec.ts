import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { pageCount } from "../src/lib/paging.ts";

// The two-column pages rest on these browser rules, so they are checked on their own first.
for (const count of [40, 70, 1]) {
  test(`${count} lines page sideways`, async ({ page }) => {
    const long = "a longer line that wraps onto a second row and must stay in one piece ".repeat(2);
    const lines = Array.from({ length: count }, (_, i) => `<p class="song-line">${i} ${i % 3 ? "short" : long}</p>`);
    await page.setContent(`<!doctype html><style>*{box-sizing:border-box;margin:0}
      ${readFileSync("src/app/pages.css", "utf8")} p{font-size:24px;line-height:40px}</style>
      <main class="song-pages">${lines.join("")}<div id="end" style="height:1px"></div></main>`);

    const contentRight = await page.evaluate(() => {
      const box = document.querySelector("main")!;
      return document.querySelector("#end")!.getBoundingClientRect().right + box.scrollLeft;
    });
    const width = await page.evaluate(() => document.querySelector("main")!.clientWidth);
    const pages = pageCount(contentRight, width);
    const report = await page.evaluate(async (pages) => {
      const box = document.querySelector("main")!;
      for (let i = 0; i < pages; i++) {
        const stop = Object.assign(document.createElement("div"), { className: "page-stop" });
        stop.style.setProperty("--page", String(i));
        box.append(stop);
      }
      const rests: number[] = [];
      for (let i = 0; i < pages; i++) {
        box.scrollTo({ left: i * box.clientWidth + 90, behavior: "instant" });
        await new Promise((done) => setTimeout(done, 100));
        rests.push(box.scrollLeft);
      }
      box.scrollTo({ left: 0, behavior: "instant" });
      const root = document.documentElement;
      const column = box.clientWidth / 2;
      const seen = new Set<number>();
      const split = [...document.querySelectorAll("p")].filter((line) => {
        const at = line.getBoundingClientRect();
        seen.add(Math.floor(at.left / column));
        return line.getClientRects().length !== 1 || at.width > column || at.bottom > box.clientHeight - 63;
      });
      return {
        down: root.scrollHeight > root.clientHeight || box.scrollHeight > box.clientHeight,
        split: split.length,
        columns: seen.size,
        scrollWidth: box.scrollWidth,
        rests,
      };
    }, pages);

    expect(report).toEqual({
      down: false,
      split: 0,
      columns: report.columns,
      scrollWidth: pages * width,
      rests: Array.from({ length: pages }, (_, i) => i * width),
    });
    expect(pages).toBe(Math.ceil(report.columns / 2));
    console.log(`${count} lines: ${report.columns} columns, ${pages} pages`);
  });
}
