"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState, type FormEvent } from "react";
import { deleteSongAction, saveSongAction } from "@/app/songs/actions";
import { importChordsOverLyrics, parseBody, unrecognisedChords } from "@/lib/chordpro";
import { knownTuning, STANDARD_TUNING, suggestKey, transposeKey, TUNINGS, tuningShift } from "@/lib/chords";
import { NOT_SAVED, orElse } from "@/lib/offline";
import type { Song } from "@/lib/songs";
import { DeleteButton } from "./DeleteButton";
import { FindLyrics } from "./FindLyrics";
import { PlaceChords } from "./PlaceChords";
import { SongText } from "./SongText";

const STEPS = Array.from({ length: 12 }, (_, step) => step);
const KEYS = [...STEPS.map((n) => transposeKey("C", n)), ...STEPS.map((n) => transposeKey("Am", n))];

const OTHER = "other";

/** One of the usual tunings, or six notes. Whatever is chosen, the form sends the notes. */
function TuningField({ stored }: { stored: string }) {
  const named = tuningShift(stored) === 0 ? STANDARD_TUNING : knownTuning(stored)?.tuning;
  const [choice, setChoice] = useState(named ?? OTHER);
  const [other, setOther] = useState(named ? "" : stored);
  const notes = choice === named ? stored : choice; // stored may write D# for Eb

  return (
    <div className="col-span-2 grid grid-cols-2 items-end gap-4">
      <div>
        <label className="label" htmlFor="tuning_choice">Tuning</label>
        <select className="field" id="tuning_choice" value={choice} onChange={(event) => setChoice(event.target.value)}>
          <option value={STANDARD_TUNING}>Standard</option>
          {TUNINGS.map(({ name, tuning }) => (
            <option key={tuning} value={tuning}>{name}</option>
          ))}
          <option value={OTHER}>Other</option>
        </select>
      </div>
      {choice === OTHER ? (
        <div>
          <label className="label" htmlFor="tuning">Strings, thickest first</label>
          <input className="field" id="tuning" name="tuning" value={other} onChange={(event) => setOther(event.target.value)} placeholder="D A D G A D" pattern=".*\S.*" autoCapitalize="characters" autoComplete="off" spellCheck={false} required />
        </div>
      ) : (
        <>
          <input type="hidden" name="tuning" value={notes} />
          {choice !== STANDARD_TUNING && <p className="mb-3 text-dim">{notes}</p>}
        </>
      )}
    </div>
  );
}

function firstKey(body: string): string {
  for (const { chord } of parseBody(body).flatMap((section) => section.lines.flat())) {
    const key = chord && suggestKey(chord);
    if (key) return key;
  }
  return "";
}

const inLists = (n: number) => (n === 0 ? "" : `, also from ${n === 1 ? "1 list" : `${n} lists`}`);

type SongFormProps = {
  song: Song | null;
  /** How many lists the song is in. */
  lists?: number;
  /** The list it was opened from. */
  listId?: string | null;
  /** Where Cancel goes. */
  back?: string;
};

export function SongForm({ song, lists = 0, listId = null, back = "/songs" }: SongFormProps) {
  const [title, setTitle] = useState(song?.title ?? "");
  const [artist, setArtist] = useState(song?.artist ?? "");
  const [body, setBody] = useState(song?.body ?? "");
  const [chosenKey, setChosenKey] = useState(song?.original_key ?? "");
  const [error, save, saving] = useActionState(
    (previous: string | null, form: FormData) => orElse(saveSongAction(song?.id ?? null, listId, previous, form), NOT_SAVED),
    null,
  );
  const paste = useRef<HTMLTextAreaElement>(null);

  const suggested = firstKey(body);
  const key = chosenKey || suggested;
  const unknown = unrecognisedChords(body);

  function submit(event: FormEvent<HTMLFormElement>) {
    // Not the form's action: React would empty the fields when the server refuses the song.
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => save(form));
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pt-4 pb-20">
      <h1 className="mb-5 text-3xl font-bold">{song ? "Edit song" : "Add song"}</h1>

      <form onSubmit={submit} className="grid items-start gap-x-8 gap-y-5 md:grid-cols-2">
        <div className="space-y-5">
          <div>
            <label className="label" htmlFor="title">Title</label>
            <input className="field" id="title" name="title" value={title} onChange={(event) => setTitle(event.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="artist">Artist</label>
            <input className="field" id="artist" name="artist" value={artist} onChange={(event) => setArtist(event.target.value)} />
          </div>

          <details open={!song} className="rounded-lg border border-line px-4">
            <summary className="min-h-12 cursor-pointer content-center font-semibold">Paste chords above lyrics</summary>
            <p id="paste-help" className="mb-2 text-sm text-dim">
              Paste the song as you found it, each chord line above its lyric, then convert it. This replaces the song text below.
            </p>
            <label className="sr-only" htmlFor="paste">Chords above lyrics</label>
            <textarea
              ref={paste}
              className="field mb-3 overflow-x-auto font-mono text-sm whitespace-pre"
              id="paste"
              rows={8}
              spellCheck={false}
              aria-describedby="paste-help"
            />
            <button
              type="button"
              className="button mb-4"
              onClick={() => paste.current?.value.trim() && setBody(importChordsOverLyrics(paste.current.value))}
            >
              Convert to song text
            </button>
          </details>

          <FindLyrics title={title} artist={artist} body={body} onBody={setBody} />
          <PlaceChords body={body} onBody={setBody} saving={saving} />

          <div>
            <label className="label" htmlFor="body">Song text, each chord in brackets before its syllable</label>
            <textarea className="field font-mono text-sm" id="body" name="body" rows={14} spellCheck={false} value={body} onChange={(event) => setBody(event.target.value)} />
          </div>
        </div>

        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="original_key">Key of these chords</label>
              <select className="field" id="original_key" name="original_key" value={key} onChange={(event) => setChosenKey(event.target.value)} aria-describedby="key-help">
                <option value="">Choose</option>
                {(KEYS.includes(key) || !key ? KEYS : [key, ...KEYS]).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="capo">Capo for these chords</label>
              <input className="field" id="capo" name="capo" type="number" min={0} max={11} defaultValue={song?.capo ?? 0} />
            </div>
            <p id="key-help" className="col-span-2 -mt-2 text-sm text-dim">
              {!chosenKey && suggested
                ? `${suggested} is a guess from the first chord. Check it before you save.`
                : "The key decides how chords are written when you change key, for example Bb or A#."}
            </p>
            <TuningField stored={song?.tuning ?? STANDARD_TUNING} />
            <div>
              <label className="label" htmlFor="time_signature">Time</label>
              <input className="field" id="time_signature" name="time_signature" placeholder="4/4" defaultValue={song?.time_signature ?? ""} />
            </div>
            <div>
              <label className="label" htmlFor="tempo_bpm">Tempo (bpm)</label>
              <input className="field" id="tempo_bpm" name="tempo_bpm" type="number" min={20} max={300} defaultValue={song?.tempo_bpm ?? ""} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="style">Rhythm or style</label>
            <input className="field" id="style" name="style" maxLength={200} placeholder="Slow ballad, fingerpicked" defaultValue={song?.style ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="youtube_url">YouTube link, to hear the song</label>
            <input className="field" id="youtube_url" name="youtube_url" type="url" placeholder="https://www.youtube.com/" aria-describedby="youtube-help" defaultValue={song?.youtube_url ?? ""} />
            <p id="youtube-help" className="mt-1 text-sm text-dim">Without a link, the play screen looks for the song on YouTube.</p>
          </div>
          <div>
            <label className="label" htmlFor="tags">Tags, separated by commas</label>
            <input className="field" id="tags" name="tags" autoCapitalize="none" defaultValue={song?.tags.join(", ")} />
          </div>
          <div>
            <label className="label" htmlFor="notes">Lesson notes</label>
            <textarea className="field" id="notes" name="notes" rows={4} defaultValue={song?.notes} />
          </div>
          <div>
            <label className="label" htmlFor="source_url">Where it came from (link)</label>
            <input className="field" id="source_url" name="source_url" type="url" placeholder="https://" defaultValue={song?.source_url ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor="copyright_status">Copyright</label>
            <select className="field" id="copyright_status" name="copyright_status" defaultValue={song?.copyright_status ?? "unknown"}>
              <option value="unknown">Not known</option>
              <option value="public_domain">Public domain</option>
              <option value="copyrighted">Copyrighted, for my own use</option>
              <option value="own">My own song</option>
            </select>
          </div>

          <section aria-labelledby="preview" className="rounded-lg border border-line p-4">
            <h2 id="preview" className="mb-3 font-semibold">Preview</h2>
            {unknown.length > 0 && (
              <p role="status" className="mb-3 text-alert">
                Not recognised, so a key change leaves them as they are: {unknown.join(", ")}
              </p>
            )}
            <div data-testid="preview" className="max-h-[60vh] overflow-y-auto">
              {body.trim() ? <SongText body={body} songKey={key || "C"} /> : <p className="text-dim">The song appears here as you type.</p>}
            </div>
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <button className="button button-main" disabled={saving}>{saving ? "Saving" : "Save song"}</button>
          <Link href={back} className="button font-normal">Cancel</Link>
          {song && (
            <DeleteButton kind="song" name={song.title} help={`The song and its lesson notes are removed${inLists(lists)}. This cannot be undone.`} action={deleteSongAction.bind(null, song.id, listId)} />
          )}
          <p role="alert" className="w-full text-alert">{error}</p>
        </div>
      </form>
    </main>
  );
}
