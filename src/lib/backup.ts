// The export file: { version: 1, songs: [...], lists: [...] }, every song with every column of its row.
// Files from before lists have no `lists`.
import { STANDARD_TUNING } from "./chords.ts";
import {
  checkList, checkSong, fitPlay, MAX_LISTS, PLAY_COLUMNS, PLAY_RULES, TEMPO, TO_CHECK, whole,
  type ListInput, type PlaySettings, type Result, type SongInput, type Stored,
} from "./song-rules.ts";

export const MAX_FILE_BYTES = 3.5 * 1024 * 1024;
export const MAX_SONGS = 2000;

export type BackupSong = SongInput & PlaySettings & {
  id: string;
  created_at: string;
  updated_at: string;
  starred_at: string | null;
};
/** A song in a list, by the id it has in the same file, with how it is played there. */
export type BackupEntry = PlaySettings & { song_id: string };
export type BackupList = ListInput & { id: string; created_at: string; updated_at: string; songs: BackupEntry[] };
export type Backup = { songs: BackupSong[]; lists: BackupList[] };

// Postgres takes no NUL and no half of a surrogate pair.
const text = (value: unknown) => typeof value === "string" && !value.includes("\0") && value.isWellFormed();
const orNull = (check: (value: unknown) => boolean) => (value: unknown) => value === null || check(value);
const date = (value: unknown) => {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value)) return false;
  const day = new Date(value);
  // JavaScript reads 30 February as 2 March; Postgres refuses it.
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 19) === value.slice(0, 19);
};

const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

type Checks<T> = Record<keyof T, (value: unknown) => boolean>;
const COLUMNS: Checks<BackupSong> = {
  id: uuid,
  title: text,
  artist: orNull(text),
  body: text,
  original_key: text,
  capo: Number.isFinite,
  tuning: text,
  time_signature: orNull(text),
  tempo_bpm: orNull(Number.isFinite),
  style: orNull(text),
  tags: (value) => Array.isArray(value) && value.every(text),
  source_url: orNull(text),
  youtube_url: orNull(text),
  copyright_status: text,
  notes: text,
  ...PLAY_RULES,
  created_at: date,
  updated_at: date,
  starred_at: orNull(date),
};
const LIST_PARTS: Checks<BackupList> = { id: uuid, name: text, note: text, created_at: date, updated_at: date, songs: Array.isArray };
const ENTRY_PARTS: Checks<BackupEntry> = { song_id: uuid, ...PLAY_RULES };
export const SONG_COLUMNS = Object.keys(COLUMNS) as (keyof BackupSong)[];

/** Columns added after version 1 was first used, with the value for a file from before them. */
export const OPTIONAL: Partial<BackupSong> = { play_simplify: false, play_tempo: null, style: null, youtube_url: null, tuning: STANDARD_TUNING, starred_at: null };

/** The first thing wrong with the parts of a song, a list or an entry, or an empty text. */
function wrongPart<T>(checks: Checks<T>, value: T): string {
  const unknown = Object.keys(Object(value)).find((name) => !Object.hasOwn(checks, name));
  if (unknown) return `"${unknown}" is not something this app knows.`;
  const wrong = (Object.keys(checks) as (keyof T & string)[]).find((name) => !checks[name](Object(value)[name]));
  return wrong ? `"${wrong}" is missing or wrong.` : "";
}

/** Reads an export file. One wrong song or list refuses the whole file, and the message names it. */
export function readBackup(json: string): Result<Backup> {
  let file: { version?: unknown; songs?: unknown; lists?: unknown };
  try {
    file = Object(JSON.parse(json));
  } catch {
    return { error: "This is not an export file from this app." };
  }
  const { songs: rawSongs, lists: rawLists = [] } = file;
  if (!Array.isArray(rawSongs) || !Array.isArray(rawLists)) return { error: "This is not an export file from this app." };
  if (file.version !== 1) return { error: `This file is version ${file.version}. The app reads version 1.` };
  if (rawSongs.length > MAX_SONGS) return { error: `The file has ${rawSongs.length} songs. The most is ${MAX_SONGS}.` };
  if (rawLists.length > MAX_LISTS) return { error: `The file has ${rawLists.length} lists. The most is ${MAX_LISTS}.` };

  const refuse = (kind: string, i: number, title: unknown, why: string) => ({
    error: `${kind} ${i + 1}${typeof title === "string" ? `, "${title}"` : ""}: ${why} Nothing was imported.`,
  });
  const songs: BackupSong[] = [];
  const songIds = new Set<string>();
  for (const [i, raw] of rawSongs.entries()) {
    const song: BackupSong = { ...OPTIONAL, ...Object(raw) };
    const wrong = wrongPart(COLUMNS, song) || (songIds.has(song.id) && "it is in the file twice.");
    if (wrong) return refuse("Song", i, song.title, wrong);
    songIds.add(song.id);
    const checked = checkSong(song);
    if ("error" in checked) return refuse("Song", i, song.title, checked.error);
    songs.push({ ...song, ...checked.song });
  }

  const lists: BackupList[] = [];
  const listIds = new Set<string>();
  for (const [i, raw] of rawLists.entries()) {
    const list: BackupList = Object(raw);
    const wrong = wrongPart(LIST_PARTS, list) || (listIds.has(list.id) && "it is in the file twice.") || wrongEntry(list.songs, songIds);
    if (wrong) return refuse("List", i, list.name, wrong);
    listIds.add(list.id);
    const checked = checkList(list);
    if ("error" in checked) return refuse("List", i, list.name, checked.error);
    lists.push({ ...list, ...checked.list });
  }
  return { songs, lists };
}

function wrongEntry(entries: BackupEntry[], songs: Set<string>): string {
  const seen = new Set<string>();
  for (const [i, entry] of entries.entries()) {
    const wrong =
      wrongPart(ENTRY_PARTS, entry) ||
      (!songs.has(entry.song_id) && "the file does not hold this song.") ||
      (seen.has(entry.song_id) && "it is in the list twice.");
    if (wrong) return `song ${i + 1}: ${wrong}`;
    seen.add(entry.song_id);
  }
  return "";
}

/** By the id in the file, and `listChoice(id)` for a list: "keep", "copy", or `replacing(row)` with the row the preview showed. */
export type Choices = Record<string, string>;
export const listChoice = (id: string) => `list-${id}`;

export type Match = {
  status: "new" | "same" | "different";
  /** The id of the library's one, and when that was last changed. */
  match: string | null;
  version: string | null;
};
export const replacing = ({ match, version }: Match) => `replace ${match} ${version}`;
export type PreviewRow = Match & { id: string; title: string; artist: string | null };
export type ListRow = Match & {
  id: string;
  name: string;
  /** How many of its songs have another key, capo or tempo in the library, so their settings may not fit there. */
  unfit: number;
};

/**
 * Finds each item of the file in the library: by id, else by name, where the identical ones go
 * before the different ones. Each one of the library is found once.
 */
function pair<T extends { id: string; updated_at: string }>(file: T[], library: T[], name: (item: T) => string, isSame: (item: T, mine: T) => boolean): Match[] {
  const byId = new Map(library.map((item) => [item.id, item]));
  const inFile = new Set(file.map(({ id }) => id));
  const byName = new Map<string, T[]>();
  for (const item of library) {
    // One that the file holds under its id is taken.
    if (!inFile.has(item.id)) byName.set(name(item), [...(byName.get(name(item)) ?? []), item]);
  }
  const found = file.map((item) => byId.get(item.id));
  for (const fits of [isSame, () => true]) {
    file.forEach((item, i) => {
      const named = byName.get(name(item)) ?? [];
      const at = found[i] ? -1 : named.findIndex((other) => fits(item, other));
      if (at >= 0) found[i] = named.splice(at, 1)[0];
    });
  }
  return file.map((item, i) => {
    const mine = found[i];
    return { status: !mine ? "new" : isSame(item, mine) ? "same" : "different", match: mine?.id ?? null, version: mine?.updated_at ?? null };
  });
}

const songName = ({ title, artist }: Pick<BackupSong, "title" | "artist">) => JSON.stringify([title, artist]).toLowerCase();

// How a song is played, its star and when it was saved do not make it a different song.
const isContent = (name: string) => !/^(?:id|play_.*|.*_at)$/.test(name);
const content = (song: BackupSong) => JSON.stringify(SONG_COLUMNS.filter(isContent).map((name) => song[name]));

/** The songs of the file beside those of the library, in the file's order. */
export function matchSongs(file: BackupSong[], library: BackupSong[]): PreviewRow[] {
  const matches = pair(file, library, songName, (song, mine) => content(song) === content(mine));
  return file.map(({ id, title, artist }, i) => ({ id, title, artist, ...matches[i] }));
}

/** The song of the library that stands for each song of the file, by the file's id. */
export type Stands = Map<string, Stored & { id: string }>;

/** What stands for the file's songs while every one that differs is kept as it is here. */
export function standsFor(file: BackupSong[], library: BackupSong[]): Stands {
  const mine = new Map(library.map((song) => [song.id, song]));
  return new Map(matchSongs(file, library).map(({ id, match }, i) => [id, mine.get(match ?? "") ?? file[i]]));
}

/** The entries of a list of the file on the songs that stand for theirs, played in a way that fits those. */
export function entriesOn(stands: Stands, list: BackupList, songs: BackupSong[]): BackupEntry[] {
  const from = new Map(songs.map((song) => [song.id, song]));
  return list.songs.map((entry) => {
    const stand = stands.get(entry.song_id)!;
    return { ...fitPlay(entry, from.get(entry.song_id)!, stand, true), song_id: stand.id };
  });
}

const played = (entry: BackupEntry) => JSON.stringify(PLAY_COLUMNS.map((name) => entry[name]));

/**
 * The lists of the file beside those of the library. Unlike for a song, how its songs are played is
 * part of a list. One with a song that has another key, capo or tempo here is never "same": what it
 * holds depends on what is chosen for that song.
 */
export function matchLists(file: Backup, library: Backup): ListRow[] {
  const stands = standsFor(file.songs, library.songs);
  const stored = ({ original_key, capo, tempo_bpm }: Stored) => JSON.stringify([original_key, capo, tempo_bpm]);
  const unfit = new Set(file.songs.filter((song) => stored(song) !== stored(stands.get(song.id)!)).map(({ id }) => id));
  const parts = (list: BackupList) => JSON.stringify([list.name, list.note, list.songs.map((entry) => [entry.song_id, played(entry)])]);
  const lists = file.lists.map((list) => ({
    ...list, songs: entriesOn(stands, list, file.songs), unfit: list.songs.filter((entry) => unfit.has(entry.song_id)).length,
  }));
  const isSame = (list: BackupList & { unfit?: number }, mine: BackupList) => !list.unfit && parts(list) === parts(mine);
  const matches = pair<BackupList & { unfit?: number }>(lists, library.lists, (list) => list.name.toLowerCase(), isSame);
  return lists.map(({ id, name, unfit }, i) => ({ id, name, unfit, ...matches[i] }));
}

/** For each song that differs, by the file's id: in how many lists of the library its settings start again if it is replaced. */
export function resetsByReplace(file: Backup, library: Backup): Record<string, number> {
  const mine = new Map(library.songs.map((song) => [song.id, song]));
  const entries = new Map<string, BackupEntry[]>();
  for (const entry of library.lists.flatMap((list) => list.songs)) {
    entries.set(entry.song_id, [...(entries.get(entry.song_id) ?? []), entry]);
  }
  const resets: Record<string, number> = {};
  matchSongs(file.songs, library.songs).forEach(({ id, status, match }, i) => {
    if (status !== "different") return;
    const fits = (entry: BackupEntry) => ({ ...entry, ...fitPlay(entry, mine.get(match!)!, file.songs[i], true) });
    resets[id] = (entries.get(match!) ?? []).filter((entry) => played(fits(entry)) !== played(entry)).length;
  });
  return resets;
}

/** Values for songs that have none, in a file of their own: { version: 1, fill: [...] }. */
export type Fill = Pick<BackupSong, "id" | "title" | "artist"> & Pick<BackupSong, (typeof FILLS)[number]>;
export const FILLS = ["time_signature", "tempo_bpm", "style"] as const;
const FILL_PARTS: Checks<Fill> = {
  id: uuid,
  title: text,
  artist: orNull(text),
  time_signature: orNull((value) => text(value) && /^\d{1,2}\/\d{1,2}$/.test(value as string)),
  tempo_bpm: orNull((value) => whole(value, TEMPO.min, TEMPO.max)),
  style: orNull((value) => text(value) && value !== "" && (value as string).trim() === value && (value as string).length <= 200),
};

/** Reads a file of values. Null when it is another kind of file, which readBackup() then reads or refuses. */
export function readFill(json: string): Result<{ fill: Fill[] }> | null {
  let file: { version?: unknown; fill?: unknown };
  try {
    file = Object(JSON.parse(json));
  } catch {
    return null;
  }
  if (!Array.isArray(file.fill)) return null;
  if (file.version !== 1) return { error: `This file is version ${file.version}. The app reads version 1.` };
  if (file.fill.length > MAX_SONGS) return { error: `The file has ${file.fill.length} songs. The most is ${MAX_SONGS}.` };
  const seen = new Set<string>();
  for (const [i, song] of (file.fill as Fill[]).entries()) {
    const wrong = wrongPart(FILL_PARTS, song) || (seen.has(song.id) && "it is in the file twice.");
    if (wrong) return { error: `Song ${i + 1}${typeof song?.title === "string" ? `, "${song.title}"` : ""}: ${wrong} Nothing was imported.` };
    seen.add(song.id);
  }
  return { fill: file.fill };
}

/**
 * What the values of a song would do. "full": it has them all. "checked": without the to-check tag it is
 * left alone, so a value nobody has heard yet is only in a song still marked to check.
 */
export type FillStatus = "fill" | "full" | "checked" | "missing";
export type FillRow = { title: string; status: FillStatus; /** The library's one. */ match: string | null };

/** The songs of a file of values in the library: by id, else by title and artist, each once. */
export function matchFill(fill: Fill[], library: BackupSong[]): FillRow[] {
  const inFile = new Set(fill.map(({ id }) => id));
  const byId = new Map(library.map((song) => [song.id, song]));
  const byName = new Map(library.filter(({ id }) => !inFile.has(id)).map((song) => [songName(song), song]));
  return fill.map((values) => {
    const mine = byId.get(values.id) ?? byName.get(songName(values));
    byName.delete(songName(values));
    const status =
      !mine ? "missing"
      : !mine.tags.includes(TO_CHECK) ? "checked"
      : FILLS.some((name) => mine[name] === null && values[name] !== null) ? "fill"
      : "full";
    return { title: values.title, status, match: mine?.id ?? null };
  });
}
