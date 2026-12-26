import type { Ref } from "react";
import { ChordBoxes } from "./ChordBoxes";
import { Sheet } from "./Sheet";

/** The shapes of every chord as the song shows it now, with the tapped one marked. */
export function ChordSheet({ ref, chords, picked, drawings }: { ref: Ref<HTMLDialogElement>; chords: string[]; picked: string; drawings: boolean }) {
  return (
    <Sheet ref={ref} title="Chords">
      {drawings ? <ChordBoxes chords={chords} picked={picked} /> : <p className="text-dim">No finger drawings for this tuning.</p>}
    </Sheet>
  );
}
