import "server-only";
import type { PoolClient } from "pg";
import { soundingKey } from "./chords";
import { query, transaction, UUID } from "./db";
import type { SongRow } from "./find";
import type { Likeness } from "./similar";
import { noBarre } from "./simplify";
import { fitPlay, PLAY_COLUMNS, PLAY_RULES, TEMPO, TO_CHECK, whole, type PlayPatch, type PlaySettings, type PlayTarget, type SongInput, type Stored } from "./song-rules";

export type Song = SongInput & PlaySettings & { id: string; starred: boolean };

/** A song without how it is played. */
export const SONG_COLUMNS = [
  "id", "title", "artist", "body", "original_key", "capo", "time_signature", "tempo_bpm", "tags",
  "source_url", "copyright_status", "notes", "style", "youtube_url", "tuning",
] as const;

export const STARRED = "starred_at IS NOT NULL AS starred";

/** Every song as the Songs page lists it. The text is read for `easy` and stays here. */
export async function listSongs(): Promise<SongRow[]> {
  const songs = await query<Song>(
    `SELECT id, title, artist, style, tags, body, original_key, capo, tuning, ${PLAY_COLUMNS.join(", ")}, ${STARRED}
     FROM songs ORDER BY lower(title), id`,
  );
  return songs.map((song) => {
    const { id, title, artist, style, tags, starred, play_capo } = song;
    return { id, title, artist, style, tags, starred, play_capo, key: soundingKey(song, song.play_transpose), easy: noBarre(song) };
  });
}

export async function getSong(id: string): Promise<Song | null> {
  if (!UUID.test(id)) return null;
  const rows = await query<Song>(
    `SELECT ${[...SONG_COLUMNS, ...PLAY_COLUMNS, STARRED].join(", ")} FROM songs WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

/**
 * Adds a song, or updates the one with this id. After a new capo or tempo, play starts from the
 * stored song again, on its own and in every list.
 */
export async function saveSong(song: SongInput, id: string | null): Promise<string | null> {
  const values = [
    song.title, song.artist, song.body, song.original_key, song.capo, song.time_signature,
    song.tempo_bpm, song.tags, song.source_url, song.copyright_status, song.notes,
    song.style, song.youtube_url, song.tuning,
  ];
  if (!id) {
    const [added] = await query<{ id: string }>(
      `INSERT INTO songs (title, artist, body, original_key, capo, time_signature, tempo_bpm,
         tags, source_url, copyright_status, notes, style, youtube_url, tuning, play_capo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $5) RETURNING id`,
      values,
    );
    return added.id;
  }
  if (!UUID.test(id)) return null;
  return transaction(async (client) => {
    const [was] = (await client.query<Stored & PlaySettings>(
      `SELECT original_key, capo, tempo_bpm, ${PLAY_COLUMNS.join(", ")} FROM songs WHERE id = $1 FOR UPDATE`,
      [id],
    )).rows;
    if (!was) return null;
    const play = fitPlay(was, was, song, false);
    await client.query(
      `UPDATE songs SET title = $1, artist = $2, body = $3, original_key = $4, capo = $5,
         time_signature = $6, tempo_bpm = $7, tags = $8, source_url = $9,
         copyright_status = $10, notes = $11, style = $12, youtube_url = $13, tuning = $14, updated_at = now(),
         ${PLAY_COLUMNS.map((name, i) => `${name} = $${i + 16}`).join(", ")}
       WHERE id = $15`,
      [...values, id, ...PLAY_COLUMNS.map((name) => play[name])],
    );
    await refit(client, id, was, song, false);
    return id;
  });
}

/** Makes the settings a changed song has in its lists fit it again. See fitPlay(). */
export async function refit(client: PoolClient, songId: string, was: Stored, now: Stored, withKey: boolean): Promise<void> {
  const entries = (await client.query<PlaySettings & { id: string }>(
    `SELECT id, ${PLAY_COLUMNS.join(", ")} FROM list_songs WHERE song_id = $1 FOR UPDATE`,
    [songId],
  )).rows;
  for (const entry of entries) {
    const play = fitPlay(entry, was, now, withKey);
    if (PLAY_COLUMNS.every((name) => play[name] === entry[name])) continue;
    await client.query(
      `UPDATE list_songs SET ${PLAY_COLUMNS.map((name, i) => `${name} = $${i + 2}`).join(", ")} WHERE id = $1`,
      [entry.id, ...PLAY_COLUMNS.map((name) => play[name])],
    );
  }
}

/** Remembers how the target is played. Writes the settings given and nothing else in its row. */
export async function savePlay(target: PlayTarget, patch: PlayPatch): Promise<void> {
  const [table, id] = "entry" in target ? ["list_songs", target.entry] : ["songs", target.song];
  const names = PLAY_COLUMNS.filter((name) => patch[name] !== undefined);
  if (!UUID.test(id) || names.length === 0) return;
  if (!names.every((name) => PLAY_RULES[name](patch[name]))) return;
  const set = names.map((name, i) => `${name} = $${i + 2}`).join(", ");
  await query(`UPDATE ${table} SET ${set} WHERE id = $1`, [id, ...names.map((name) => patch[name])]);
}

/** Puts a star on a song or takes it off. Not an edit: `updated_at` stays, or an import would leave the song alone. */
export async function setStar(id: string, on: boolean): Promise<void> {
  if (!UUID.test(id)) return;
  await query("UPDATE songs SET starred_at = CASE WHEN $2 THEN coalesce(starred_at, now()) END WHERE id = $1", [id, on]);
}

/** Makes this the song's own tempo. Play starts from it again, on its own and in every list. */
export async function setTempo(id: string, bpm: number): Promise<void> {
  if (!UUID.test(id) || !whole(bpm, TEMPO.min, TEMPO.max)) return;
  await transaction(async (client) => {
    const [was] = (await client.query<Stored>("SELECT original_key, capo, tempo_bpm FROM songs WHERE id = $1 FOR UPDATE", [id])).rows;
    if (!was) return;
    await client.query("UPDATE songs SET tempo_bpm = $2, play_tempo = NULL, updated_at = now() WHERE id = $1", [id, bpm]);
    await refit(client, id, was, { ...was, tempo_bpm: bpm }, false);
  });
}

/** Takes the to-check tag off a song, or puts it back. An edit, so an import prepared before it leaves the song alone. */
export async function setChecked(id: string, checked: boolean): Promise<void> {
  if (!UUID.test(id)) return;
  await query(
    `UPDATE songs SET tags = CASE WHEN $2 THEN array_remove(tags, $3) ELSE array_append(tags, $3) END, updated_at = now()
     WHERE id = $1 AND ($3 = ANY(tags)) = $2`,
    [id, checked, TO_CHECK],
  );
}

/** The other songs still to check: how many, and the first one after this song by title, from the top again after the last. */
export type ToCheck = { next: { id: string; title: string } | null; left: number };

export async function nextToCheck(afterId: string): Promise<ToCheck> {
  const rows = await query<{ id: string; title: string }>(
    `SELECT s.id, s.title FROM songs s LEFT JOIN songs here ON here.id = $1
     WHERE $2 = ANY(s.tags) AND s.id IS DISTINCT FROM $1
     ORDER BY (lower(s.title), s.id) < (lower(here.title), here.id), lower(s.title), s.id`,
    [UUID.test(afterId) ? afterId : null, TO_CHECK],
  );
  return { next: rows[0] ?? null, left: rows.length };
}

/** What similarSongs() needs of every song. */
export function getLikenesses(): Promise<Likeness[]> {
  return query<Likeness>("SELECT id, title, artist, body, original_key, capo, tuning, tempo_bpm FROM songs");
}

export async function deleteSong(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await query("DELETE FROM songs WHERE id = $1", [id]);
}
