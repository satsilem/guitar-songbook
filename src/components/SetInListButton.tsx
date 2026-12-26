"use client";

import { useState, useTransition, type ReactNode } from "react";
import { setInListAction } from "@/app/lists/actions";
import { orElse } from "@/lib/offline";

type SetInListButtonProps = { listId: string; songId: string; on: boolean; name: string; className?: string; children: ReactNode };

/** Puts a song in a list or takes it out. For a row that wraps: a failure gets a line of its own below. */
export function SetInListButton({ listId, songId, on, name, className = "", children }: SetInListButtonProps) {
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const press = () =>
    start(async () => {
      const done = await orElse(setInListAction(listId, songId, on).then(() => true), false);
      setFailed(!done);
    });
  return (
    <>
      <button type="button" className={`button font-normal ${className}`} aria-label={name} aria-disabled={busy} onClick={() => !busy && press()}>{children}</button>
      {failed && <p role="alert" className="basis-full text-alert">No connection: the list is not changed. Try again.</p>}
    </>
  );
}
