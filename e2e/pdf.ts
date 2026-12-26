import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

export type Word = { page: number; text: string; x: number; right: number; y: number };

/** Every word of a PDF with its place in points. The PDF is kept in .tmp/ under `name`, to look at. */
export function pdfWords(pdf: Buffer, name: string): Word[] {
  mkdirSync(".tmp/pdf", { recursive: true });
  const file = `.tmp/pdf/${name}.pdf`;
  writeFileSync(file, pdf);
  let html: string;
  try {
    html = execFileSync("pdftotext", ["-bbox", file, "-"], { encoding: "utf8", maxBuffer: 50_000_000 });
  } catch (error) {
    throw new Error("The print tests read PDFs with pdftotext: install poppler-utils", { cause: error });
  }
  return html.split("<page ").slice(1).flatMap((text, i) =>
    [...text.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)"[^>]*>(.*?)<\/word>/g)].map(([, x, y, right, word]) => ({
      page: i + 1, text: word, x: Number(x), right: Number(right), y: Number(y),
    })),
  );
}
