import Link from "next/link";
import { useState } from "react";
import { setInListAction, songListsAction } from "@/app/lists/actions";
import type { SongList } from "@/lib/lists";
import { LoadedSheet } from "./LoadedSheet";
import { SwitchButton } from "./SwitchButton";

/** Every list with a switch: is this song in it? `playing`: the list it is played from, which has to keep it. */
export function ListsSheet({ songId, playing }: { songId: string; playing: string | null }) {
  return (
    <LoadedSheet title="Lists" button="Choose lists" load={() => songListsAction(songId)}>
      {(lists) => <Switches songId={songId} playing={playing} stored={lists} />}
    </LoadedSheet>
  );
}

function Switches({ songId, playing, stored }: { songId: string; playing: string | null; stored: SongList[] }) {
  const [lists, setLists] = useState(stored);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(""); // the list whose switch waits for the server

  function set(id: string, on: boolean) {
    if (saving === id) return;
    const show = (value: boolean) => setLists((now) => now.map((list) => (list.id === id ? { ...list, on: value } : list)));
    show(on);
    setSaving(id);
    setInListAction(id, songId, on).then(
      () => setFailed(false),
      () => {
        show(!on);
        setFailed(true);
      },
    ).finally(() => setSaving(""));
  }

  if (lists.length === 0) return <p>No lists yet. <Link href="/lists" className="text-chord underline">Make the first one</Link></p>;
  return (
    <>
      <p role="alert" className="text-alert empty:hidden">{failed && "No connection: the last change is not saved."}</p>
      <ul className="divide-y divide-line">
        {lists.map((list) => (
          <li key={list.id} className="flex min-h-16 items-center justify-between gap-4 py-2">
            <span className="min-w-0">
              <span className="block font-semibold">{list.name}</span>
              {list.id === playing && <span className="block text-sm text-dim">You are playing from this list.</span>}
            </span>
            <SwitchButton name={list.name} on={list.on} set={(on) => set(list.id, on)} disabled={list.id === playing} />
          </li>
        ))}
      </ul>
    </>
  );
}
