import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { parseChoFile, unrecognisedChords } from "../src/lib/chordpro.ts";
import { script, sql } from "./db.ts";

test("seeding again adds nothing and changes nothing", async () => {
  await sql("UPDATE songs SET body = 'X' WHERE title = 'Greensleeves'");
  expect(script("seed.mts")).toContain("added 0, kept 5");
  expect((await sql("SELECT body FROM songs WHERE title = 'Greensleeves'"))[0].body).toBe("X");

  await sql("DELETE FROM songs WHERE title = 'Greensleeves'");
  expect(script("seed.mts")).toContain("added 1, kept 4");
});

test("every seed file is complete and every chord is known", () => {
  const files = readdirSync("db/seeds");
  expect(files).toHaveLength(5);
  for (const file of files) {
    const song = parseChoFile(readFileSync(`db/seeds/${file}`, "utf8"));
    expect(song.title, file).not.toBe("");
    expect(song.original_key, file).toMatch(/^[A-G][#b]?m?$/);
    expect(song.source_url, file).toMatch(/^https:/);
    expect(song.copyright_status, file).toBe("public_domain");
    expect(unrecognisedChords(song.body), file).toEqual([]);
  }
});
