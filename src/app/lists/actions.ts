"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, requireSession } from "@/lib/auth";
import { deleteList, getSongLists, moveEntries, saveList, setInList, type SongList } from "@/lib/lists";
import { checkList, MAX_LISTS } from "@/lib/song-rules";

export type Saved = { error: string } | { saved: true } | null;

/** Saves a list's name and note. A new list opens. */
export async function saveListAction(id: string | null, _previous: Saved, form: FormData): Promise<Saved> {
  if (!(await getSession())) return { error: "You are signed out. Sign in in another tab, then save again." };
  const checked = checkList({ name: String(form.get("name") ?? ""), note: String(form.get("note") ?? "") });
  if ("error" in checked) return checked;
  const saved = await saveList(id, checked.list);
  if (!saved) return { error: id ? "This list no longer exists." : `There are already ${MAX_LISTS} lists. Delete one first.` };
  if (!id) redirect(`/lists/${saved}`);
  refresh();
  return { saved: true };
}

export async function deleteListAction(id: string): Promise<void> {
  await requireSession();
  await deleteList(String(id));
  redirect("/lists");
}

/** Every list, and whether the song is in it. */
export async function songListsAction(songId: string): Promise<SongList[]> {
  await requireSession();
  return getSongLists(String(songId));
}

export async function setInListAction(listId: string, songId: string, on: boolean): Promise<void> {
  await requireSession();
  await setInList(String(listId), String(songId), on === true);
  refresh();
}

/** Returns what went wrong, or an empty text. */
export async function moveEntriesAction(listId: string, shown: string[], to: string[]): Promise<string> {
  await requireSession();
  if (![shown, to].every((ids) => Array.isArray(ids) && ids.every((id) => typeof id === "string"))) return "Try again.";
  const moved = await moveEntries(String(listId), shown, to);
  refresh();
  return moved ? "" : "The list was changed somewhere else. This is how it is now: move the song again.";
}
