"use client";

import { startTransition, useId, useRef, useState } from "react";
import { orElse } from "@/lib/offline";

type DeleteButtonProps = {
  /** "song" or "list", as the buttons call it. */
  kind: string;
  name: string;
  help: string;
  action: () => Promise<void>;
};

/** A Delete button that asks first. */
export function DeleteButton({ kind, name, help, action }: DeleteButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [error, setError] = useState("");

  function remove() {
    setError("");
    startTransition(async () => {
      const done = await orElse(action().then(() => true), false);
      if (!done) setError("Not deleted. Check the connection and try again.");
    });
  }

  return (
    <>
      <button type="button" className="button ml-auto font-normal text-alert" onClick={() => dialog.current?.showModal()}>
        Delete
      </button>
      <dialog ref={dialog} aria-labelledby={title} className="m-auto max-w-sm rounded-xl border border-line bg-panel p-6 text-ink">
        <h2 id={title} className="text-xl font-bold">Delete {name}?</h2>
        <p className="mt-2 mb-6 text-dim">{help}</p>
        <p role="alert" className="mb-4 text-alert empty:hidden">{error}</p>
        <div className="flex justify-end gap-3">
          <button type="button" className="button" autoFocus onClick={() => dialog.current?.close()}>Keep it</button>
          <button type="button" className="button text-alert" onClick={remove}>Delete {kind}</button>
        </div>
      </dialog>
    </>
  );
}
