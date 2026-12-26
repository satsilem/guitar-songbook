import type { ReactNode } from "react";
import { soundingKey } from "@/lib/chords";
import { capoStep, type PlayPatch, type PlaySettings } from "@/lib/song-rules";
import type { Song } from "@/lib/songs";
import { Stepper } from "./Stepper";

const EDGES = "pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))]";

type PlayBarProps = {
  song: Song;
  play: PlaySettings;
  set: (patch: PlayPatch) => void;
  /** Whether a capo step keeps the shapes, instead of the sound. */
  keepShapes: boolean;
  speed: number;
  scroll: (speed: number) => void;
  toggleScroll: () => void;
  beating: boolean;
  toggleBeat: () => void;
  openMore: () => void;
};

export function PlayBar({ song, play, set, keepShapes, speed, scroll, toggleScroll, beating, toggleBeat, openMore }: PlayBarProps) {
  const { play_transpose: transpose, play_capo: capo } = play;
  const [capoDown, capoUp] = [capoStep(play, -1, keepShapes), capoStep(play, 1, keepShapes)];
  const keyAt = (steps: number) => soundingKey(song, steps);
  const setKey = (steps: number) => set({ play_transpose: (steps + 12) % 12 }); // an octave up is the same chords
  return (
    <div role="group" aria-label="Play controls" className={`fixed inset-x-0 bottom-0 grid grid-cols-2 gap-y-2 border-t border-line bg-stage pt-2 md:grid-cols-4 ${EDGES}`}>
      <Stepper name="Key" lessLabel="Key down" moreLabel="Key up" less={() => setKey(transpose - 1)} more={() => setKey(transpose + 1)}>
        <span className="text-lg font-bold text-chord" aria-hidden="true">{keyAt(transpose)}</span>
        <select className="absolute inset-0 cursor-pointer opacity-0" aria-label="Key" value={transpose} onChange={(event) => setKey(Number(event.target.value))}>
          {Array.from({ length: 12 }, (_, steps) => (
            <option key={steps} value={steps}>{keyAt(steps)}{steps === 0 && " (original)"}</option>
          ))}
        </select>
      </Stepper>
      <Stepper name="Capo" lessLabel="Capo down" moreLabel="Capo up" atMin={!capoDown} atMax={!capoUp} less={() => capoDown && set(capoDown)} more={() => capoUp && set(capoUp)}>
        <span className={`text-lg font-bold ${capo ? "text-capo" : ""}`}>{capo || "none"}</span>
      </Stepper>
      <Stepper name="Scroll" lessLabel="Scroll slower" moreLabel="Scroll faster" atMin={speed === 0} atMax={speed === 5} less={() => scroll(speed - 1)} more={() => scroll(speed + 1)}>
        <span className={`text-lg font-bold ${speed ? "text-chord" : ""}`} aria-hidden="true">{speed || "off"}</span>
        <button type="button" className="absolute inset-0 cursor-pointer touch-manipulation opacity-0" aria-pressed={speed > 0} onClick={toggleScroll}>
          Auto-scroll
        </button>
      </Stepper>
      <div className="flex items-center justify-center gap-2">
        <button type="button" className={`button ${beating ? "border-chord text-chord" : ""}`} aria-pressed={beating} onClick={toggleBeat}>Beat</button>
        <button type="button" className="button" aria-haspopup="dialog" onClick={openMore}>More</button>
      </div>
    </div>
  );
}

type HiddenBarProps = Pick<PlayBarProps, "speed" | "toggleScroll"> & {
  show: () => void;
  /** The way to the next song of a list. */
  next: ReactNode;
};

/** What stays on screen while the bar is hidden. */
export function HiddenBar({ speed, toggleScroll, show, next }: HiddenBarProps) {
  return (
    <div role="group" aria-label="Hidden controls" className={`fixed right-0 bottom-0 flex gap-2 ${EDGES}`}>
      {next}
      <button type="button" className={`button ${speed ? "border-chord text-chord" : "font-normal"}`} aria-label="Auto-scroll" aria-pressed={speed > 0} onClick={toggleScroll}>
        Scroll
      </button>
      <button type="button" className="button font-normal" onClick={show}>Controls</button>
    </div>
  );
}
