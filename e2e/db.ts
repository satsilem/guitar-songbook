import { execFileSync } from "node:child_process";
import pg from "pg";
import { E2E_ENV } from "./env.ts";

const pool = new pg.Pool({ connectionString: E2E_ENV.DATABASE_URL, max: 2, allowExitOnIdle: true });

export async function sql(text: string, params: unknown[] = []) {
  return (await pool.query(text, params)).rows;
}

/** Runs one of scripts/ against the e2e database and returns what it printed. */
export function script(name: string, input = ""): string {
  return execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", `scripts/${name}`], {
    env: { ...process.env, DATABASE_URL: E2E_ENV.DATABASE_URL },
    input,
    encoding: "utf8",
  });
}

export async function songId(title: string): Promise<string> {
  return (await sql("SELECT id FROM songs WHERE title = $1", [title]))[0].id;
}

/** A list with these songs in this order, each played as the song itself is. */
export async function makeList(name: string, titles: string[], note = ""): Promise<string> {
  const [{ id }] = await sql("INSERT INTO lists (name, note) VALUES ($1, $2) RETURNING id", [name, note]);
  await sql(
    `INSERT INTO list_songs (list_id, song_id, position, play_transpose, play_capo, play_simplify, play_tempo)
     SELECT $1, songs.id, t.place, play_transpose, play_capo, play_simplify, play_tempo
     FROM unnest($2::text[]) WITH ORDINALITY AS t (title, place) JOIN songs USING (title)`,
    [id, titles],
  );
  return id;
}

/** Runs `during` while another transaction has done `text` and not committed it. It commits after `during`. */
export async function meanwhile(text: string, params: unknown[], during: () => Promise<unknown>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(text, params);
    await during();
    await client.query("COMMIT");
  } finally {
    client.release();
  }
}
