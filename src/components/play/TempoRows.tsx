import { useEffect, useRef, useState } from "react";
import { PAUSE, tapTempo } from "@/lib/beat";
import { TEMPO } from "@/lib/song-rules";
import { Row } from "./Row";
import { Stepper } from "./Stepper";

// Milliseconds after the last tap: a beat and a half, so a slow beat is not cut off between two taps.
const settled = (bpm: number) => Math.min(PAUSE, Math.max(1000, 90_000 / bpm));

export type Tempo = {
  bpm: number;
  /** The song's own. */
  own: number | null;
  set: (bpm: number) => void;
  /** Makes this the song's own. False when that did not get through. */
  keep: (bpm: number) => Promise<boolean>;
};

/** The rows of the More sheet that set the tempo: by steps, by tapping, and for good. */
export function TempoRows({ bpm, own, set, keep }: Tempo) {
  const times = useRef<number[]>([]);
  const timer = useRef(0);
  const waiting = useRef<(() => void) | null>(null); // sets the tapped tempo
  const [tapped, setTapped] = useState<number | null>(null);
  const [keeping, setKeeping] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = tapped ?? bpm;
  // Leaving the song within that moment still keeps what was tapped.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      waiting.current?.();
    },
    [],
  );

  function tap(at: number) {
    times.current.push(at);
    const found = tapTempo(times.current);
    setTapped(found);
    window.clearTimeout(timer.current);
    // Set once, after the last tap: a running beat would stumble at every one.
    waiting.current = found ? () => set(found) : null;
    if (found) timer.current = window.setTimeout(settle, settled(found));
  }

  function settle() {
    window.clearTimeout(timer.current);
    waiting.current?.();
    waiting.current = null;
    times.current = [];
    setTapped(null);
  }

  function step(by: number) {
    settle();
    set(Math.min(TEMPO.max, Math.max(TEMPO.min, shown + by)));
  }

  async function keepIt() {
    if (keeping) return;
    settle();
    setKeeping(true);
    setFailed(!(await keep(shown)));
    setKeeping(false);
  }

  return (
    <>
      <Row name="Beat" help={own ? `The song's tempo is ${own}.` : "The song has no tempo, so it starts at 80."}>
        <Stepper name="Tempo" lessLabel="Slower beat" moreLabel="Faster beat" atMin={shown === TEMPO.min} atMax={shown === TEMPO.max} less={() => step(-5)} more={() => step(5)}>
          <span className="text-lg font-bold">{shown}</span>
        </Stepper>
      </Row>
      <Row name="Tap the tempo" help="Tap along with the song, three times or more.">
        <button type="button" className="button" onClick={(event) => tap(event.timeStamp)}>Tap</button>
      </Row>
      {shown !== own && (
        <Row name="Keep as the song's tempo" help={failed ? "No connection: the tempo is not kept. Try again." : "Without this, only the beat here changes."}>
          <button type="button" className="button font-normal" aria-disabled={keeping} onClick={keepIt}>Keep {shown}</button>
        </Row>
      )}
    </>
  );
}
