"use client";

import Link from "next/link";
import { startTransition, useLayoutEffect, useOptimistic, useRef, useState } from "react";
import { moveEntriesAction } from "@/app/lists/actions";
import { soundingKey } from "@/lib/chords";
import type { Entry } from "@/lib/lists";
import { orElse } from "@/lib/offline";
import { SetInListButton } from "./SetInListButton";

/** The songs of a list in their order, each with buttons to move it and take it out. */
export function ListEntries({ listId, entries }: { listId: string; entries: Entry[] }) {
  const [order, setOrder] = useOptimistic(entries);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const pressed = useRef<HTMLButtonElement>(null);

  // The browser drops the focus of a button whose row it moves.
  useLayoutEffect(() => {
    pressed.current?.focus({ preventScroll: true });
    pressed.current = null;
  }, [order]);

  function move(from: number, by: number, button: HTMLButtonElement) {
    const next = [...order];
    const [entry] = next.splice(from, 1);
    next.splice(from + by, 0, entry);
    pressed.current = button;
    const ids = (list: Entry[]) => list.map(({ id }) => id);
    startTransition(async () => {
      setOrder(next);
      const problem = await orElse(moveEntriesAction(listId, ids(order), ids(next)), "No connection: the order is not saved.");
      setError(problem);
      setSaid(problem ? "" : `${entry.title} is now ${from + by + 1} of ${next.length}`);
      if (problem) pressed.current = button; // its row goes back
    });
  }

  return (
    <>
      <p role="alert" className="mb-3 text-alert empty:hidden">{error}</p>
      <p role="status" className="sr-only">{said}</p>
      <ol className="border-t border-line">
        {order.map((entry, i) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-1 border-b border-line py-2">
            <Link href={`/lists/${listId}/songs/${entry.song_id}`} prefetch={false} className="min-h-12 min-w-0 flex-1 content-center">
              <span className="block text-lg leading-tight font-semibold">{entry.title}</span>
              <span className="block text-dim">
                <span className="sr-only">Key </span>
                <span className="font-bold text-chord">{soundingKey(entry, entry.play_transpose)}</span>
                {entry.play_capo > 0 && <> <span className="capo">Capo {entry.play_capo}</span></>}
                {entry.artist && ` ${entry.artist}`}
              </span>
            </Link>
            {([["up", -1, "↑", i === 0], ["down", 1, "↓", i === order.length - 1]] as const).map(([way, by, arrow, atEnd]) => (
              // Not `disabled` at the ends: that would drop the focus of someone moving a song all the way.
              <button key={way} type="button" className="button px-0 text-xl" aria-label={`Move ${entry.title} ${way}`} aria-disabled={atEnd} onClick={(event) => !atEnd && move(i, by, event.currentTarget)}>
                {arrow}
              </button>
            ))}
            <SetInListButton listId={listId} songId={entry.song_id} on={false} className="px-0 text-xl" name={`Take ${entry.title} out`}>×</SetInListButton>
          </li>
        ))}
      </ol>
    </>
  );
}
