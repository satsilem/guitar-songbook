import "server-only";
import { query, transaction, UUID } from "./db";
import { MAX_LISTS, PLAY_COLUMNS, type ListInput, type PlaySettings } from "./song-rules";
import { getSong, SONG_COLUMNS, STARRED, type Song } from "./songs";

export type List = ListInput & { id: string };

/** A song in a list. Its play settings are the ones kept in there. */
export type Entry = Pick<Song, "title" | "artist" | "original_key" | "capo" | "tuning"> & PlaySettings & {
  id: string;
  song_id: string;
};

const PLAY = PLAY_COLUMNS.join(", ");
// An import looks at this date before it replaces a list.
const TOUCH = "UPDATE lists SET updated_at = now() WHERE id = $1";

export function getLists(): Promise<(List & { songs: number })[]> {
  return query(
    `SELECT id, name, note, (SELECT count(*)::int FROM list_songs WHERE list_id = lists.id) AS songs
     FROM lists ORDER BY lower(name), id`,
  );
}

export async function getList(id: string): Promise<(List & { entries: Entry[] }) | null> {
  if (!UUID.test(id)) return null;
  const [list] = await query<List>("SELECT id, name, note FROM lists WHERE id = $1", [id]);
  if (!list) return null;
  const entries = await query<Entry>(
    `SELECT e.id, e.song_id, s.title, s.artist, s.original_key, s.capo, s.tuning,
            ${PLAY_COLUMNS.map((name) => `e.${name}`).join(", ")}
     FROM list_songs e JOIN songs s ON s.id = e.song_id WHERE e.list_id = $1 ORDER BY e.position`,
    [id],
  );
  return { ...list, entries };
}

/** A list with its whole songs in their order, each as it is played in there. */
export async function getListSongs(id: string): Promise<{ list: List; songs: Song[] } | null> {
  if (!UUID.test(id)) return null;
  const [list] = await query<List>("SELECT id, name, note FROM lists WHERE id = $1", [id]);
  if (!list) return null;
  const songs = await query<Song>(
    `SELECT ${[...SONG_COLUMNS.map((name) => `s.${name}`), ...PLAY_COLUMNS.map((name) => `e.${name}`), STARRED].join(", ")}
     FROM list_songs e JOIN songs s ON s.id = e.song_id WHERE e.list_id = $1 ORDER BY e.position`,
    [id],
  );
  return { list, songs };
}

/** Where a song stands in a list: what its play screen needs to go on from there. */
export type Place = {
  list: { id: string; name: string };
  number: number;
  of: number;
  previous: { song_id: string; title: string } | null;
  next: { song_id: string; title: string } | null;
};

/** A song as it is played in a list. Null when the list does not hold it. */
export async function getListEntry(listId: string, songId: string): Promise<{ id: string; song: Song; place: Place } | null> {
  const [list, song] = await Promise.all([getList(listId), getSong(songId)]);
  const at = list?.entries.findIndex((entry) => entry.song_id === song?.id) ?? -1;
  if (!list || !song || at < 0) return null;
  const { id, play_transpose, play_capo, play_simplify, play_tempo } = list.entries[at];
  const step = (by: number) => {
    const entry = list.entries[at + by];
    return entry ? { song_id: entry.song_id, title: entry.title } : null;
  };
  return {
    id,
    song: { ...song, play_transpose, play_capo, play_simplify, play_tempo },
    place: { list: { id: list.id, name: list.name }, number: at + 1, of: list.entries.length, previous: step(-1), next: step(1) },
  };
}

/** Adds a list, or updates the one with this id. Null when it is gone, or when there are too many. */
export async function saveList(id: string | null, { name, note }: ListInput): Promise<string | null> {
  if (id && !UUID.test(id)) return null;
  const rows = id
    ? await query<{ id: string }>("UPDATE lists SET name = $1, note = $2, updated_at = now() WHERE id = $3 RETURNING id", [name, note, id])
    : await query<{ id: string }>(
        "INSERT INTO lists (name, note) SELECT $1, $2 WHERE (SELECT count(*) FROM lists) < $3 RETURNING id",
        [name, note, MAX_LISTS],
      );
  return rows[0]?.id ?? null;
}

/** Deletes the list and its entries. The songs stay. */
export async function deleteList(id: string): Promise<void> {
  if (UUID.test(id)) await query("DELETE FROM lists WHERE id = $1", [id]);
}

/** A list, and whether a song is in it. */
export type SongList = { id: string; name: string; on: boolean };

export function getSongLists(songId: string): Promise<SongList[]> {
  return query(
    `SELECT id, name, EXISTS (SELECT 1 FROM list_songs WHERE list_id = lists.id AND song_id = $1) AS on
     FROM lists ORDER BY lower(name), id`,
    [UUID.test(songId) ? songId : null],
  );
}

export async function countListsOf(songId: string): Promise<number> {
  const [row] = await query<{ lists: number }>("SELECT count(*)::int AS lists FROM list_songs WHERE song_id = $1", [songId]);
  return row.lists;
}

/** Puts a song last in a list, played as it is played now, or takes it out. */
export async function setInList(listId: string, songId: string, on: boolean): Promise<void> {
  if (!UUID.test(listId) || !UUID.test(songId)) return;
  await transaction(async (client) => {
    // The song first: an edit that is being saved decides which settings fit it.
    await client.query("SELECT 1 FROM songs WHERE id = $1 FOR SHARE", [songId]);
    await client.query("SELECT 1 FROM lists WHERE id = $1 FOR UPDATE", [listId]);
    if (on) {
      await client.query(
        `INSERT INTO list_songs (list_id, song_id, position, ${PLAY})
         SELECT lists.id, songs.id, (SELECT coalesce(max(position), 0) + 1 FROM list_songs WHERE list_id = $1), ${PLAY}
         FROM lists, songs WHERE lists.id = $1 AND songs.id = $2
         ON CONFLICT (list_id, song_id) DO NOTHING`,
        [listId, songId],
      );
    } else {
      await client.query("DELETE FROM list_songs WHERE list_id = $1 AND song_id = $2", [listId, songId]);
    }
    await client.query(TOUCH, [listId]);
  });
}

/** Changes the order from `shown` to `to`. False, and nothing written, when `shown` is no longer the order. */
export function moveEntries(listId: string, shown: string[], to: string[]): Promise<boolean> {
  return transaction(async (client) => {
    if (!UUID.test(listId)) return false;
    await client.query("SELECT 1 FROM lists WHERE id = $1 FOR UPDATE", [listId]);
    const stored = (await client.query<{ id: string }>(
      "SELECT id FROM list_songs WHERE list_id = $1 ORDER BY position",
      [listId],
    )).rows.map(({ id }) => id);
    const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
    if (!same(shown, stored) || !same([...to].sort(), [...stored].sort())) return false;
    await client.query(
      `UPDATE list_songs SET position = o.place FROM unnest($1::uuid[]) WITH ORDINALITY AS o (id, place)
       WHERE list_songs.id = o.id`,
      [to],
    );
    await client.query(TOUCH, [listId]);
    return true;
  });
}

/** The play screen of a song: in this list when the list holds it, else on its own. */
export async function playPath(songId: string, listId: string | null): Promise<string> {
  const entry = listId && (await getListEntry(listId, songId));
  return entry ? `/lists/${entry.place.list.id}/songs/${entry.song.id}` : `/songs/${songId}`;
}
