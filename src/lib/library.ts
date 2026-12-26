// The whole library, to and from an export file.
import "server-only";
import type { PoolClient } from "pg";
import {
  entriesOn, FILLS, listChoice, matchFill, matchLists, matchSongs, replacing, SONG_COLUMNS, standsFor,
  type Backup, type BackupEntry, type BackupList, type BackupSong, type Choices, type Fill, type FillStatus,
} from "./backup";
import { transaction } from "./db";
import { PLAY_COLUMNS, TO_CHECK } from "./song-rules";
import { refit } from "./songs";

// Dates as text: a JavaScript date would drop the microseconds.
const dateText = (name: string) => `to_char(${name} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS ${name}`;
const SONGS = `SELECT ${SONG_COLUMNS.map((name) => (name.endsWith("_at") ? dateText(name) : name)).join(", ")}
  FROM songs ORDER BY lower(title), id`;
const LISTS = `SELECT id, name, note, ${dateText("created_at")}, ${dateText("updated_at")},
    coalesce((SELECT json_agg(json_build_object(${["song_id", ...PLAY_COLUMNS].map((name) => `'${name}', ${name}`).join(", ")}) ORDER BY position)
              FROM list_songs WHERE list_id = lists.id), '[]') AS songs
  FROM lists ORDER BY lower(name), id`;

async function read(client: PoolClient): Promise<Backup> {
  const songs = (await client.query<BackupSong>(SONGS)).rows;
  return { songs, lists: (await client.query<BackupList>(LISTS)).rows };
}

/** Every song with every column, and every list, all as they are at one moment. */
export function exportLibrary(): Promise<Backup> {
  return transaction(async (client) => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    return read(client);
  });
}

export type Counts = { added: number; replaced: number; kept: number };

/**
 * Writes the songs and lists of a file, all or none. They are matched again inside the
 * transaction: Replace leaves one alone that is not the one the preview showed, or was edited since.
 * One that was deleted since is new, so the file's is added.
 */
export function importLibrary(file: Backup, choices: Choices): Promise<{ songs: Counts; lists: Counts }> {
  return transaction(async (client) => {
    await client.query("SELECT 1 FROM songs ORDER BY id FOR UPDATE");
    await client.query("SELECT 1 FROM lists ORDER BY id FOR UPDATE");
    const library = await read(client);
    const stands = standsFor(file.songs, library.songs);
    const listRows = matchLists(file, library);
    const songs = await importSongs(client, file.songs, library.songs, choices, stands);
    const counts = { added: 0, replaced: 0, kept: 0 };
    for (const [i, row] of listRows.entries()) {
      const { status, match } = row;
      const list = file.lists[i];
      const choice = choices[listChoice(list.id)];
      const entries = entriesOn(stands, list, file.songs);
      if (status === "new" || (status === "different" && choice === "copy")) {
        await addList(client, { ...list, id: status === "new" ? list.id : crypto.randomUUID() }, entries);
        counts.added++;
      } else if (status === "different" && choice === replacing(row)) {
        await client.query("DELETE FROM lists WHERE id = $1", [match]);
        await addList(client, { ...list, id: match! }, entries);
        counts.replaced++;
      } else counts.kept++;
    }
    return { songs, lists: counts };
  });
}

/** Leaves in `stands` which song each one of the file became. */
async function importSongs(client: PoolClient, file: BackupSong[], library: BackupSong[], choices: Choices, stands: ReturnType<typeof standsFor>): Promise<Counts> {
  const columns = SONG_COLUMNS.join(", ");
  const mine = new Map(library.map((song) => [song.id, song]));
  const add: BackupSong[] = [];
  const replace: BackupSong[] = [];
  matchSongs(file, library).forEach((row, i) => {
    const { status, match } = row;
    const choice = choices[file[i].id];
    const put = (list: BackupSong[], id: string) => {
      list.push({ ...file[i], id });
      stands.set(file[i].id, { ...file[i], id });
    };
    if (status === "new") put(add, file[i].id);
    else if (status === "different" && choice === "copy") put(add, crypto.randomUUID());
    else if (status === "different" && choice === replacing(row)) put(replace, match!);
  });
  await client.query(
    `INSERT INTO songs (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::songs, $1)`,
    [JSON.stringify(add)],
  );
  // A star is given in this library, so the song keeps the one it has here.
  const replaced = SONG_COLUMNS.filter((name) => name !== "starred_at").join(", ");
  await client.query(
    `UPDATE songs SET (${replaced}) = (SELECT ${replaced} FROM jsonb_populate_recordset(NULL::songs, $1) f WHERE f.id = songs.id)
     WHERE id = ANY($2::uuid[])`,
    [JSON.stringify(replace), replace.map(({ id }) => id)],
  );
  // The song itself is played as the file says, which fits it. In the lists here it has other settings.
  for (const song of replace) await refit(client, song.id, mine.get(song.id)!, song, true);
  return { added: add.length, replaced: replace.length, kept: file.length - add.length - replace.length };
}

/** Writes values into the songs that have none, never over one that is there, and says what became of each. */
export function fillLibrary(fill: Fill[]): Promise<Record<FillStatus, number>> {
  return transaction(async (client) => {
    const rows = matchFill(fill, (await client.query<BackupSong>(SONGS)).rows);
    const values = fill.flatMap((song, i) => (rows[i].status === "fill" ? [{ ...song, id: rows[i].match }] : []));
    // Looked at once more while writing: a value or a check may have come in since the lines above.
    const { rowCount } = await client.query(
      `UPDATE songs SET ${FILLS.map((name) => `${name} = coalesce(songs.${name}, f.${name})`).join(", ")}, updated_at = now()
       FROM jsonb_populate_recordset(NULL::songs, $1) f
       WHERE f.id = songs.id AND $2 = ANY(songs.tags)
         AND (${FILLS.map((name) => `(songs.${name} IS NULL AND f.${name} IS NOT NULL)`).join(" OR ")})`,
      [JSON.stringify(values), TO_CHECK],
    );
    const count = (status: FillStatus) => rows.filter((row) => row.status === status).length;
    return { fill: rowCount ?? 0, full: count("full") + values.length - (rowCount ?? 0), checked: count("checked"), missing: count("missing") };
  });
}

async function addList(client: PoolClient, list: BackupList, entries: BackupEntry[]): Promise<void> {
  await client.query(
    "INSERT INTO lists (id, name, note, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)",
    [list.id, list.name, list.note, list.created_at, list.updated_at],
  );
  const rows = entries.map((entry, i) => ({ ...entry, list_id: list.id, position: i + 1 }));
  const columns = ["list_id", "song_id", "position", ...PLAY_COLUMNS].join(", ");
  await client.query(
    `INSERT INTO list_songs (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::list_songs, $1)`,
    [JSON.stringify(rows)],
  );
}
