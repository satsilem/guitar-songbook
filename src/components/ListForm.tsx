"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { saveListAction, type Saved } from "@/app/lists/actions";
import type { List } from "@/lib/lists";
import { NOT_SAVED, orElse } from "@/lib/offline";

/** The name of a new list, or the name and note of `list`. */
export function ListForm({ list }: { list: List | null }) {
  const [state, save, saving] = useActionState(
    (previous: Saved, form: FormData) => orElse<Saved>(saveListAction(list?.id ?? null, previous, form), { error: NOT_SAVED }),
    null,
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    // Not the form's action: React would empty the fields when the server refuses the list.
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => save(form));
  }

  return (
    <form onSubmit={submit} className="space-y-4 pb-4">
      <div>
        <label className="label" htmlFor="name">{list ? "Name" : "Name of a new list"}</label>
        <input className="field" id="name" name="name" defaultValue={list?.name} maxLength={100} required placeholder={list ? undefined : "Lesson 1"} autoComplete="off" />
      </div>
      {list && (
        <div>
          <label className="label" htmlFor="note">Note</label>
          <textarea className="field" id="note" name="note" rows={3} defaultValue={list.note} maxLength={2000} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button className="button button-main" disabled={saving}>{list ? "Save" : "Add list"}</button>
        <p role="status">{!saving && state && "saved" in state && "Saved."}</p>
      </div>
      <p role="alert" className="text-alert empty:hidden">{state && "error" in state && state.error}</p>
    </form>
  );
}
