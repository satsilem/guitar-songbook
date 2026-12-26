import { useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";

// The list whose songs are played with the bar hidden, so it stays hidden on the way to the next song.
let hiddenIn: string | null = null;

/** The bar, shown or hidden, and the sheets that open over the song. `listId`: the list being played, if any. */
export function useBar(listId: string | null) {
  const [shown, setShownHere] = useState(() => listId === null || hiddenIn !== listId);
  const [picked, setPicked] = useState(""); // the chord that was tapped
  const controls = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLDialogElement>(null);
  const diagrams = useRef<HTMLDialogElement>(null);

  function setShown(next: boolean) {
    hiddenIn = next ? null : listId;
    setShownHere(next);
  }

  /** From a button, which then disappears: the focus moves on instead of getting lost. */
  function show(next: boolean) {
    more.current?.close();
    flushSync(() => setShown(next));
    [...(controls.current?.querySelectorAll("button") ?? [])].at(-1)?.focus();
  }

  function openChords(chord: string) {
    more.current?.close();
    flushSync(() => setPicked(chord));
    diagrams.current?.showModal();
    diagrams.current?.querySelector("[data-picked]")?.scrollIntoView({ block: "center" });
  }

  /** A tap on a chord opens its diagram, a tap anywhere else in the song hides or shows the bar. */
  function tapSong(event: MouseEvent) {
    const chord = (event.target as Element).closest(".song-chord:not([data-silent])");
    if (chord) openChords(chord.textContent);
    else setShown(!shown);
  }

  const openMore = () => more.current?.showModal();
  return { shown, show, picked, openChords, openMore, tapSong, controls, more, diagrams };
}
export type Bar = Omit<ReturnType<typeof useBar>, "controls" | "more" | "diagrams">;
