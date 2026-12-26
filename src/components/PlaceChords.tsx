"use client";

import { memo, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { cleanChord, isNoChord, mapBody } from "@/lib/chordpro";
import { isChord } from "@/lib/chords";
import { arm, chartOf, move, openPlace, other, remove, rename, tap, targetsOf, undo, walk, type Place, type Target } from "@/lib/place";

type PlaceChordsProps = {
  /** The song text in the form. */
  body: string;
  onBody: (body: string) => void;
};
type ButtonProps = PlaceChordsProps & {
  /** While the song is being saved: opening the screen then would drop the answer to the save. */
  saving: boolean;
};

/** Opens a full screen where a tap on a word puts a chord there. Each tap changes the text in the form, and nothing else. */
export function PlaceChords({ body, onBody, saving }: ButtonProps) {
  const [open, setOpen] = useState(false);

  function show() {
    // A history entry of its own, so the phone's Back closes the screen and not the form.
    window.history.pushState(null, "", window.location.href);
    setOpen(true);
  }

  return (
    <div>
      <button type="button" className="button" disabled={saving || !body.trim()} onClick={show}>Place chords</button>
      {/* Outside the form: Enter in a field here must not save the song. */}
      {open && createPortal(<PlacingScreen body={body} onBody={onBody} onClosed={() => setOpen(false)} />, document.body)}
    </div>
  );
}

function PlacingScreen({ body, onBody, onClosed }: PlaceChordsProps & { onClosed: () => void }) {
  const [place, setPlace] = useState(() => openPlace(body));
  const [typed, setTyped] = useState<string | null>(null); // null while the field for another chord is closed
  const [steps, setSteps] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const song = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const id = useId();

  // The way out is always the browser's Back: Done and Escape ask for it, and here it arrives.
  function leave() {
    if (leaving.current) return;
    leaving.current = true;
    window.history.back();
  }
  useEffect(() => {
    const box = dialog.current!;
    if (!box.open) box.showModal();
    song.current!.focus();
    const closed = () => {
      leaving.current = true;
      box.close(); // before it goes, so the focus returns to the button that opened it
      onClosed();
    };
    window.addEventListener("popstate", closed);
    return () => window.removeEventListener("popstate", closed);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for as long as the screen is there
  }, []);

  function step(next: Place) {
    setPlace(next);
    setSteps(steps + 1);
    if (next.body !== place.body) onBody(next.body);
  }

  const chart = chartOf(place.body);
  const sections = mapBody(place.body);
  const lines = sections.flatMap((section) => section.lines);
  const firstLines = sections.map((_, s) => sections.slice(0, s).reduce((sum, section) => sum + section.lines.length, 0));
  const inLine = (line: number, at: number | null) => (at !== null && at >= lines[line].start && at <= lines[line].end ? at - lines[line].start : null);
  const cursorLine = lines.findIndex((_, i) => inLine(i, place.cursor) !== null);
  const cursorId = cursorLine < 0 ? undefined : `${id}-${cursorLine}-${inLine(cursorLine, place.cursor)}`;
  useEffect(() => {
    if (cursorId) document.getElementById(cursorId)?.scrollIntoView({ block: "nearest" });
  }, [cursorId]);

  function tapped(event: MouseEvent) {
    const target = (event.target as Element).closest<HTMLElement>("[data-at]");
    const line = target?.closest<HTMLElement>("[data-line]");
    if (target && line) step(tap(place, lines[Number(line.dataset.line)].start + Number(target.dataset.at)));
  }

  function pressed(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // the browser's own, like Alt and ← for Back
    if (/^(Arrow|Home|End)/.test(event.key)) step(walk(place, event.key));
    else if (event.key === "Enter" || event.key === " ") {
      if (place.cursor !== null) step(tap(place, place.cursor));
    } else return;
    event.preventDefault();
  }

  function add(name: string) {
    const next = other(place, name);
    step(next);
    if (next.armed !== cleanChord(name.trim())) return; // refused: the field stays
    setTyped(null);
    song.current?.focus();
  }

  const selected = place.selected === null ? null : /^\[([^\]]+)/.exec(place.body.slice(place.selected))?.[1];

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onClose={leave}
      className="m-0 h-dvh max-h-none w-full max-w-none flex-col bg-stage text-ink open:flex"
    >
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <h2 id={`${id}-title`} className="mr-auto text-xl font-bold">Place chords</h2>
        <button type="button" className="button font-normal" aria-disabled={!place.steps.length} onClick={() => step(undo(place))}>Undo</button>
        <button type="button" className="button button-main" onClick={leave}>Done</button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {chart.length > 0 && (
          <details open className="place-chart shrink-0 overflow-y-auto border-b border-line px-4 max-md:max-h-[30dvh] md:w-64 md:border-r md:border-b-0">
            <summary className="min-h-12 cursor-pointer content-center font-semibold">Chords of the song</summary>
            {chart.map(({ label, lines }, s) => (
              <section key={s} className="mb-3">
                {label && <h3 className="text-sm font-semibold text-dim">{label}</h3>}
                {lines.map((parts, l) => (
                  <p key={l} className="flex flex-wrap gap-x-3 font-bold text-chord">
                    {parts.map(({ chord, text }, c) => <span key={c}>{chord} {text.trim() && <span className="font-normal text-dim">{text.trim()}</span>}</span>)}
                  </p>
                ))}
              </section>
            ))}
          </details>
        )}
        <div
          ref={song}
          role="group"
          aria-label="The song. Arrow keys move, Enter places the chosen chord"
          aria-activedescendant={cursorId}
          tabIndex={0}
          className="place-song min-h-0 flex-1 overflow-y-auto px-4 py-3"
          onClick={tapped}
          onKeyDown={pressed}
        >
          {sections.map((section, s) => (
            <section key={s} className="mb-4">
              {section.label && <h3 className="text-sm font-semibold text-dim">{section.label}</h3>}
              {section.lines.map(({ start, end }, l) => {
                const line = firstLines[s] + l;
                return <PlaceLine key={line} id={`${id}-${line}`} line={line} text={place.body.slice(start, end)} selected={inLine(line, place.selected)} cursor={inLine(line, place.cursor)} />;
              })}
            </section>
          ))}
        </div>
      </div>

      <div className="border-t border-line px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <p role="status" className="mb-1 min-h-5 text-sm text-dim">
          {/* A new element each time, or a screen reader stays silent when two steps say the same. */}
          <span key={steps}>{place.said || "Choose a chord, then tap where it goes."}</span>
        </p>
        {selected && (
          <div role="group" aria-label={`${selected}, selected`} className="mb-2 flex flex-wrap gap-2">
            <button type="button" className="button" aria-label="Move left" onClick={() => step(move(place, -1))}>◀</button>
            <button type="button" className="button" aria-label="Move right" onClick={() => step(move(place, 1))}>▶</button>
            <button
              type="button"
              className="button font-normal"
              onClick={() => {
                step(remove(place));
                song.current?.focus(); // this row goes away
              }}
            >
              Remove
            </button>
            {place.armed !== null && place.armed !== selected && (
              <button
                type="button"
                className="button font-normal"
                onClick={() => {
                  step(rename(place));
                  song.current?.focus(); // this button goes away
                }}
              >
                Make it {place.armed}
              </button>
            )}
          </div>
        )}
        {typed !== null && (
          <div className="mb-2 flex gap-2">
            <input
              className="field min-w-0 flex-1"
              aria-label="Another chord"
              placeholder="F#m7"
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && add(typed)}
            />
            <button type="button" className="button" onClick={() => add(typed)}>Add</button>
            <button type="button" className="button" aria-label="N.C., no chord" onClick={() => add("N.C.")}>N.C.</button>
          </div>
        )}
        <div className="flex gap-2">
          <div role="group" aria-label="Chords to place" className="place-bar flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {place.bar.map((chord) => (
              <button
                key={chord}
                type="button"
                className="button shrink-0 text-chord aria-pressed:border-chord aria-pressed:bg-chord aria-pressed:text-stage"
                aria-pressed={chord === place.armed}
                data-unknown={isChord(chord) || isNoChord(chord) ? undefined : ""}
                onClick={() => step(arm(place, chord))}
              >
                {chord}
              </button>
            ))}
          </div>
          <button type="button" className="button shrink-0 font-normal" aria-expanded={typed !== null} onClick={() => setTyped(typed === null ? "" : null)}>Other</button>
        </div>
      </div>
    </dialog>
  );
}

/** Chords over the piece they belong to; what touches is one word. */
function wordsOf(line: string): { chords: Target[]; piece: Target | null }[][] {
  const words: { chords: Target[]; piece: Target | null }[][] = [];
  let next = 0; // where the target before this one ended
  for (const target of targetsOf(line)) {
    if (target.kind === "end") break;
    if (!words.length || target.at > next) words.push([]);
    const word = words.at(-1)!;
    const last = word.at(-1);
    const part = last && !last.piece ? last : { chords: [], piece: null };
    if (part !== last) word.push(part);
    if (target.kind === "chord") part.chords.push(target);
    else part.piece = target;
    next = target.at + target.text.length + (target.kind === "chord" ? 2 : 0);
  }
  return words;
}

type PlaceLineProps = {
  /** What the ids of its targets start with. */
  id: string;
  line: number;
  text: string;
  /** Places in this line. */
  selected: number | null;
  cursor: number | null;
};

/** One line of the song. Drawn again only when its own text or marks change: a song can have hundreds. */
const PlaceLine = memo(function PlaceLine({ id, line, text, selected, cursor }: PlaceLineProps) {
  const words = wordsOf(text);
  const hasPieces = words.flat().some(({ piece }) => piece);
  const end = text.trim() ? text.length : null;
  const mark = (at: number) => ({ id: `${id}-${at}`, "data-at": at, "data-cursor": at === cursor ? "" : undefined, role: "button" });
  return (
    <div className="place-line" data-line={line}>
      {words.map((word, w) => (
        <span key={w} className="place-word">
          {word.map(({ chords, piece }, p) => (
            <span key={p} className="place-part">
              {chords.length > 0 && (
                <span className="flex">
                  {chords.map(({ at, text: chord }) => (
                    <span key={at} {...mark(at)} className="place-chord" aria-label={`Chord ${chord}`} aria-pressed={at === selected} data-unknown={isChord(chord) || isNoChord(chord) ? undefined : ""}>
                      {chord}
                    </span>
                  ))}
                </span>
              )}
              {piece && <span {...mark(piece.at)} className="place-piece">{piece.text}</span>}
              {!piece && hasPieces && <span className="place-gap" />}
            </span>
          ))}
        </span>
      ))}
      {end !== null && <span {...mark(end)} className="place-end" aria-label="End of the line">+</span>}
    </div>
  );
});
