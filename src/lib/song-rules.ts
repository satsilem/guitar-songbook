// What a song and a list may hold. The forms and the import both go through checkSong() and checkList().

import { STANDARD_TUNING, TUNING_PATTERN } from "./chords.ts";

/** What went right, or a message for the person. */
export type Result<T> = T | { error: string };

export const COPYRIGHT = ["public_domain", "copyrighted", "own", "unknown"] as const;

/** The tag of a song that nobody has played through yet. */
export const TO_CHECK = "to-check";

export type SongInput = {
  title: string;
  artist: string | null;
  body: string;
  original_key: string;
  capo: number;
  /** Six notes, thickest string first. */
  tuning: string;
  time_signature: string | null;
  tempo_bpm: number | null;
  /** Rhythm or style, in the person's words. */
  style: string | null;
  tags: string[];
  source_url: string | null;
  youtube_url: string | null;
  copyright_status: string;
  notes: string;
};

export const whole = (n: unknown, min: number, max: number) =>
  Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

export const TEMPO = { min: 20, max: 300 };

/** How a song was last played, with the values each setting may take. Never part of the song itself. */
export const PLAY_RULES = {
  play_transpose: (value: unknown) => whole(value, 0, 11),
  play_capo: (value: unknown) => whole(value, 0, 11),
  play_simplify: (value: unknown) => typeof value === "boolean",
  play_tempo: (value: unknown) => value === null || whole(value, TEMPO.min, TEMPO.max),
};
export type PlaySettings = {
  play_transpose: number;
  play_capo: number;
  play_simplify: boolean;
  /** Null plays at the song's own tempo. */
  play_tempo: number | null;
};
export type PlayPatch = Partial<PlaySettings>;
export const PLAY_COLUMNS = Object.keys(PLAY_RULES) as (keyof PlaySettings)[];

/**
 * The capo one fret up (1) or down (-1): the sound stays and the shapes change, or with `keepShapes`
 * the other way round. Null past the ends of the neck.
 */
export function capoStep(play: PlaySettings, by: 1 | -1, keepShapes: boolean): PlayPatch | null {
  const play_capo = play.play_capo + by;
  if (!PLAY_RULES.play_capo(play_capo)) return null;
  return keepShapes ? { play_capo, play_transpose: (play.play_transpose + by + 12) % 12 } : { play_capo };
}

/** Whose settings a play screen changes: the song's own, or those of the song in one list. */
export type PlayTarget = { song: string } | { entry: string };

/** The parts of a stored song that play settings were chosen for. */
export type Stored = Pick<SongInput, "original_key" | "capo" | "tempo_bpm">;

/**
 * Settings saved for one version of a song, on another. What no longer fits starts from the song:
 * key and capo after a change of the stored capo, and of the stored key `withKey`; tempo after a new tempo.
 * An edit goes without `withKey`: correcting the name of the key keeps "two steps up".
 */
export function fitPlay(play: PlaySettings, was: Stored, now: Stored, withKey: boolean): PlaySettings {
  const moved = was.capo !== now.capo || (withKey && was.original_key !== now.original_key);
  return {
    ...play,
    ...(moved && { play_transpose: 0, play_capo: now.capo }),
    ...(was.tempo_bpm !== now.tempo_bpm && { play_tempo: null }),
  };
}

const clean = (text: string) => text.trim().normalize("NFC");

/** "d  a d g a e♭" is "D A D G A Eb". No tuning is the standard one. */
const cleanTuning = (text: string) =>
  clean(text).split(/\s+/).filter(Boolean)
    .map((note) => note[0].toUpperCase() + note.slice(1).toLowerCase().replace("♭", "b").replace("♯", "#")).join(" ") || STANDARD_TUNING;

/** Tidies a song and checks it. The first rule it breaks is the message. */
export function checkSong(raw: SongInput): Result<{ song: SongInput }> {
  const song: SongInput = {
    title: clean(raw.title),
    artist: clean(raw.artist ?? "") || null,
    body: raw.body.normalize("NFC").replace(/\r\n/g, "\n").trimEnd(),
    original_key: clean(raw.original_key),
    capo: raw.capo,
    tuning: cleanTuning(raw.tuning),
    time_signature: clean(raw.time_signature ?? "") || null,
    tempo_bpm: raw.tempo_bpm,
    style: clean(raw.style ?? "") || null,
    tags: [...new Set(raw.tags.map((tag) => clean(tag).toLowerCase()).filter(Boolean))],
    source_url: clean(raw.source_url ?? "") || null,
    youtube_url: clean(raw.youtube_url ?? "") || null,
    copyright_status: clean(raw.copyright_status) || "unknown",
    notes: clean(raw.notes),
  };
  const error = problem(song);
  return error ? { error } : { song };
}

const YOUTUBE = /^https:\/\/(?:(?:www\.|m\.|music\.)?youtube\.com|youtu\.be)\//i;

/** What to search a song by: title and artist. "Traditional" is nobody's name. */
export function searchWords(title: string, artist: string | null): string[] {
  return [title, artist ?? ""].map((words) => words.trim()).filter((words, i) => words && !(i === 1 && words === "Traditional"));
}

/** Where to hear the song: its own link, or a search on YouTube. */
export function listenUrl({ title, artist, youtube_url }: Pick<SongInput, "title" | "artist" | "youtube_url">): string {
  return youtube_url ?? `https://www.youtube.com/results?${new URLSearchParams({ search_query: searchWords(title, artist).join(" ") })}`;
}

/** Where to look for a chord sheet: a search on Google. */
export function chordsUrl(title: string, artist: string | null): string {
  return `https://www.google.com/search?${new URLSearchParams({ q: [...searchWords(title, artist), "chords"].join(" ") })}`;
}

export type ListInput = { name: string; note: string };
export const MAX_LISTS = 200;

/** Tidies a list's name and note and checks them. */
export function checkList(raw: ListInput): Result<{ list: ListInput }> {
  const list = { name: clean(raw.name), note: clean(raw.note).replace(/\r\n/g, "\n") };
  if (!list.name) return { error: "Give the list a name." };
  if (list.name.length > 100) return { error: "The name of a list is at most 100 characters." };
  if (list.note.length > 2000) return { error: "The note of a list is at most 2,000 characters." };
  return { list };
}

function problem(song: SongInput): string | null {
  if (!song.title) return "Give the song a title.";
  if (!song.body.trim()) return "The song has no text yet.";
  if (!/^[A-G][#b]?m?$/.test(song.original_key)) return "Choose the key, for example G or Am.";
  if (!whole(song.capo, 0, 11)) return "The capo is a fret from 0 to 11.";
  if (!TUNING_PATTERN.test(song.tuning)) return "The tuning is six notes, thickest string first, for example D A D G B E.";
  if (song.tempo_bpm !== null && !whole(song.tempo_bpm, TEMPO.min, TEMPO.max)) return `The tempo is a number from ${TEMPO.min} to ${TEMPO.max}.`;
  if (song.source_url && !/^https?:\/\//i.test(song.source_url)) return "The source starts with https://";
  if (song.style && song.style.length > 200) return "The rhythm or style is at most 200 characters.";
  if (song.youtube_url && !YOUTUBE.test(song.youtube_url)) return "The YouTube link starts with https://www.youtube.com/ or https://youtu.be/";
  if (!COPYRIGHT.some((status) => status === song.copyright_status)) return "Choose a copyright status.";
  return null;
}
