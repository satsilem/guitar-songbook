"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, getSession, requireSession } from "@/lib/auth";
import {
  matchFill, matchLists, matchSongs, MAX_FILE_BYTES, readBackup, readFill, resetsByReplace,
  type Backup, type Choices, type Fill, type FillRow, type FillStatus, type ListRow, type PreviewRow,
} from "@/lib/backup";
import { getList, playPath } from "@/lib/lists";
import { checkSong, type PlayPatch, type PlayTarget, type Result } from "@/lib/song-rules";
import { findLyrics, type Lookup } from "@/lib/lrclib";
import { exportLibrary, fillLibrary, importLibrary, type Counts } from "@/lib/library";
import { similarSongs, type Similar } from "@/lib/similar";
import { deleteSong, getLikenesses, nextToCheck, savePlay, saveSong, setChecked, setStar, setTempo, type ToCheck } from "@/lib/songs";

const SIGNED_OUT = "You are signed out. Sign in in another tab, then";

/** Saves the song form. Returns what is wrong, or goes to the song's play screen, in the list it was opened from. */
export async function saveSongAction(
  id: string | null,
  listId: string | null,
  _previous: string | null,
  form: FormData,
): Promise<string | null> {
  // Not requireSession(): its redirect would throw away what was typed.
  if (!(await getSession())) return `${SIGNED_OUT} save again.`;
  const text = (name: string) => String(form.get(name) ?? "");
  const checked = checkSong({
    title: text("title"),
    artist: text("artist"),
    body: text("body"),
    original_key: text("original_key"),
    capo: Number(text("capo")),
    tuning: text("tuning"),
    time_signature: text("time_signature"),
    tempo_bpm: text("tempo_bpm").trim() ? Number(text("tempo_bpm")) : null,
    style: text("style"),
    tags: text("tags").split(","),
    source_url: text("source_url"),
    youtube_url: text("youtube_url"),
    copyright_status: text("copyright_status"),
    notes: text("notes"),
  });
  if ("error" in checked) return checked.error;

  const saved = await saveSong(checked.song, id);
  if (!saved) return "This song no longer exists.";
  const path = await playPath(saved, listId);
  refresh(); // or the browser's Back button shows the Songs page without it
  redirect(path);
}

/** Looks for a song's lyrics on LRCLIB. They go to the form that asked; nothing is stored here. */
export async function findLyricsAction(title: string, artist: string): Promise<Lookup> {
  // Not requireSession(): its redirect would throw away what was typed.
  if (!(await getSession())) return { error: `${SIGNED_OUT} search again.` };
  return findLyrics(String(title), String(artist));
}

export async function savePlayAction(target: PlayTarget, patch: PlayPatch): Promise<void> {
  await requireSession();
  await savePlay(Object(target), Object(patch));
  refresh(); // or the browser's Back button shows the song in its old key
}

export async function setStarAction(songId: string, on: boolean): Promise<void> {
  await requireSession();
  await setStar(String(songId), on === true);
  refresh(); // or the Songs page shows the old star
}

/** Takes the to-check tag off, or puts it back, and says what is still to check. */
export async function setCheckedAction(songId: string, checked: boolean): Promise<ToCheck> {
  await requireSession();
  await setChecked(String(songId), checked === true);
  refresh(); // or the Songs page shows the old tag
  return nextToCheck(String(songId));
}

/** Keeps a tempo that was found while playing as the song's own. */
export async function keepTempoAction(songId: string, bpm: number): Promise<void> {
  await requireSession();
  await setTempo(String(songId), Number(bpm));
  refresh();
}

/** The songs of the library most like this one. */
export async function similarSongsAction(id: string): Promise<Similar[]> {
  await requireSession();
  const library = await getLikenesses();
  const song = library.find((one) => one.id === id);
  return song ? similarSongs(song, library) : [];
}

export async function deleteSongAction(id: string, listId: string | null): Promise<void> {
  await requireSession();
  await deleteSong(id);
  const list = listId && (await getList(listId));
  redirect(list ? `/lists/${list.id}` : "/songs");
}

async function fileIn(form: FormData): Promise<Result<Backup | { fill: Fill[] }>> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an export file." };
  if (file.size > MAX_FILE_BYTES) return { error: "The file is larger than 3.5 MB." };
  const json = await file.text();
  return readFill(json) ?? readBackup(json);
}

/** What importing the file would do. `resets`: see resetsByReplace(). */
export type Preview = { songs: PreviewRow[]; lists: ListRow[]; resets: Record<string, number> };

/** Says what importing the file would do. Writes nothing. */
export async function previewImportAction(form: FormData): Promise<Result<Preview | { fill: FillRow[] }>> {
  if (!(await getSession())) return { error: `${SIGNED_OUT} choose the file again.` };
  const file = await fileIn(form);
  if ("error" in file) return file;
  const library = await exportLibrary();
  if ("fill" in file) return { fill: matchFill(file.fill, library.songs) };
  return { songs: matchSongs(file.songs, library.songs), lists: matchLists(file, library), resets: resetsByReplace(file, library) };
}

export type Imported = { songs: Counts; lists: Counts } | { filled: Record<FillStatus, number> };

/** Imports the file, with `choices` for the songs and lists that differ from the library's. */
export async function confirmImportAction(form: FormData): Promise<Result<Imported>> {
  if (!(await getSession())) return { error: `${SIGNED_OUT} import again.` };
  const file = await fileIn(form);
  if ("error" in file) return file;
  let choices: Choices;
  try {
    choices = Object(JSON.parse(String(form.get("choices") ?? "{}")));
  } catch {
    return { error: "The choices could not be read. Choose the file again." };
  }
  try {
    const imported = "fill" in file ? { filled: await fillLibrary(file.fill) } : await importLibrary(file, choices);
    refresh();
    return imported;
  } catch (error) {
    console.error("import failed", error);
    return { error: "The import failed and nothing was changed." };
  }
}

export async function signOutAction(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in");
}
