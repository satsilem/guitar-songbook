"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { confirmImportAction, previewImportAction, type Imported, type Preview } from "@/app/songs/actions";
import { listChoice, MAX_FILE_BYTES, replacing, type FillRow, type FillStatus, type Match } from "@/lib/backup";
import type { Counts } from "@/lib/library";
import type { Result } from "@/lib/song-rules";

const many = (n: number, kind: string) => (n === 1 ? `1 ${kind}` : `${n} ${kind}s`);
const report = (done: Counts) => `${done.added} added, ${done.replaced} replaced, ${done.kept} left as they were.`;

export function ImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | { fill: FillRow[] } | null>(null);
  const [done, setDone] = useState<Imported | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  /** Sends the file and hands over a good answer. A lost connection keeps the screen as it is. */
  function send<T extends object>(form: FormData, action: (form: FormData) => Promise<Result<T>>, accept: (answer: T) => void) {
    setError("");
    start(async () => {
      try {
        const answer = await action(form);
        if ("error" in answer) setError(answer.error);
        else accept(answer);
      } catch {
        setError("The file could not be sent. Check the connection and try again.");
      }
    });
  }

  function choose(chosen: File | undefined) {
    setFile(chosen ?? null);
    setPreview(null);
    setDone(null);
    setError("");
    if (!chosen) return;
    if (chosen.size > MAX_FILE_BYTES) return setError("The file is larger than 3.5 MB.");
    const form = new FormData();
    form.set("file", chosen);
    send(form, previewImportAction, setPreview);
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const choices = Object.fromEntries(new FormData(event.currentTarget));
    const form = new FormData();
    form.set("file", file!);
    form.set("choices", JSON.stringify(choices));
    send(form, confirmImportAction, setDone);
  }

  return (
    <>
      <label className="label" htmlFor="file">Export file</label>
      <input
        id="file"
        type="file"
        accept=".json,application/json"
        className="field file:mr-3 file:min-h-8 file:rounded-md file:border-0 file:bg-line file:px-3 file:text-ink"
        onChange={(event) => choose(event.target.files?.[0])}
      />
      <p role="alert" className="mt-3 text-alert">{error}</p>

      {preview && !done && (
        <form onSubmit={confirm} className="mt-4 space-y-6">
          {"fill" in preview ? (
            <Values rows={preview.fill} />
          ) : (
            <>
              <Group
                kind="song"
                rows={preview.songs.map((song) => {
                  const resets = preview.resets[song.id];
                  const help = resets ? `If you replace it, your settings for it start again in ${many(resets, "list")}.` : "";
                  return { ...song, field: song.id, name: song.title, detail: song.artist ?? "", help };
                })}
              />
              {preview.lists.length > 0 && (
                <Group
                  kind="list"
                  rows={preview.lists.map((list) => ({ ...list, field: listChoice(list.id), detail: "", help: "" }))}
                  more={preview.lists.filter((list) => list.unfit > 0).map((list) =>
                    `${list.name}: ${many(list.unfit, "song")} of it ${list.unfit === 1 ? "has" : "have"} another key, capo or tempo in your library. The settings in the file fit only if you replace or copy ${list.unfit === 1 ? "that song" : "those songs"} too.`,
                  )}
                />
              )}
            </>
          )}
          <div className="mt-5 flex gap-3">
            <button className="button button-main" disabled={busy}>{busy ? "Importing" : "Import"}</button>
            <Link href="/songs" className="button font-normal">Cancel</Link>
          </div>
        </form>
      )}
      <p role="status" className="mt-4">
        {done
          ? `Done: ${"filled" in done ? `${many(done.filled.fill, "song")} filled in, ${done.filled.full + done.filled.checked + done.filled.missing} left as they were.` : report(done.songs)}`
          : busy && !preview ? "Reading the file" : ""}
      </p>
      {done && "lists" in done && preview && "lists" in preview && preview.lists.length > 0 && <p>Lists: {report(done.lists)}</p>}
      {done && <Link href="/songs" className="button button-main mt-3">See the songs</Link>}
    </>
  );
}

/** What a file of values would do. It asks nothing: a value that is there always stays. */
function Values({ rows }: { rows: FillRow[] }) {
  const of = (status: FillStatus) => rows.filter((row) => row.status === status);
  return (
    <section aria-label="values">
      <h2 className="text-xl font-bold">Values for {many(rows.length, "song")} in this file</h2>
      <p className="mt-2">Tempo, time signature and style, only where a song has none. Nothing of yours is replaced.</p>
      <ul className="mt-2 text-dim">
        <li>{of("fill").length} to fill in</li>
        <li>{of("full").length} with nothing empty, left as they are</li>
        <li>{of("checked").length} already checked, left as they are</li>
        <li>{of("missing").length} not in your library{of("missing").length > 0 && `: ${of("missing").map(({ title }) => title).join(", ")}`}</li>
      </ul>
    </section>
  );
}

type Row = Match & {
  /** The name of its choice in the form. */
  field: string;
  name: string;
  detail: string;
  help: string;
};

/** Where "Replace" stands among the choices. */
const REPLACE = 1;

/** What would happen to the songs, or to the lists, with a choice for each one that differs. */
function Group({ kind, rows, more = [] }: { kind: string; rows: Row[]; more?: string[] }) {
  const count = (status: Match["status"]) => rows.filter((row) => row.status === status).length;
  const different = rows.filter((row) => row.status === "different");
  const choices = useRef<HTMLUListElement>(null);
  function replaceAll() {
    // The choices live in the form, not in state, so each one can still be changed after this.
    for (const choice of choices.current!.querySelectorAll("select")) choice.value = choice.options[REPLACE].value;
  }
  return (
    <section aria-label={`${kind}s`}>
      <h2 className="text-xl font-bold">{many(rows.length, kind)} in this file</h2>
      <ul className="mt-2 text-dim">
        <li>{count("new")} new, will be added</li>
        <li>{count("same")} already here, nothing to do</li>
        <li>{different.length} different from yours</li>
      </ul>
      {more.map((line) => <p key={line} className="mt-2">{line}</p>)}
      {different.length > 1 && (
        <button type="button" className="button mt-4 font-normal" onClick={replaceAll}>Replace all with the file&apos;s</button>
      )}
      {different.length > 0 && (
        <ul ref={choices} className="mt-4 border-t border-line">
          {different.map((row) => (
            <li key={row.field} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
              <label htmlFor={row.field}>
                <span className="block font-semibold">{row.name}</span>
                {row.detail && <span className="block text-dim">{row.detail}</span>}
              </label>
              <select id={row.field} name={row.field} aria-describedby={row.help ? `${row.field}-help` : undefined} className="field w-auto">
                <option value="keep">Keep mine</option>
                <option value={replacing(row)}>Replace with the file&apos;s</option>
                <option value="copy">Add as a copy</option>
              </select>
              {row.help && <p id={`${row.field}-help`} className="w-full text-sm text-dim">{row.help}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
