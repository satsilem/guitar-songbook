// Adds the songs in db/seeds that are not in the database yet, matched on title.
// A song that exists is never touched. Run: npm run db:seed
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";
import { parseChoFile } from "../src/lib/chordpro.ts";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const folder = new URL("../db/seeds/", import.meta.url);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

let added = 0;
let kept = 0;
for (const file of readdirSync(folder).filter((name) => name.endsWith(".cho")).sort()) {
  const song = parseChoFile(readFileSync(new URL(file, folder), "utf8"));
  const { rowCount } = await client.query(
    `INSERT INTO songs (title, artist, body, original_key, capo, play_capo, time_signature,
                        tempo_bpm, tags, source_url, copyright_status)
     SELECT $1, $2, $3, $4, $5::smallint, $5::smallint, $6, $7::smallint, $8::text[], $9, $10
     WHERE NOT EXISTS (SELECT 1 FROM songs WHERE lower(title) = lower($1))`,
    [
      song.title, song.artist, song.body, song.original_key, song.capo, song.time_signature,
      song.tempo_bpm, song.tags, song.source_url, song.copyright_status,
    ],
  );
  if (rowCount) added++;
  else kept++;
  console.log(`${rowCount ? "added" : "kept "}  ${song.title}`);
}
console.log(`added ${added}, kept ${kept}`);
await client.end();
