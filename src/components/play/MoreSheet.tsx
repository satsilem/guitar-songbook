import type { ReactNode, Ref } from "react";
import { Row } from "./Row";
import { Sheet } from "./Sheet";
import { Stepper } from "./Stepper";
import { SwitchButton, type Switch } from "./SwitchButton";
import { TempoRows, type Tempo } from "./TempoRows";

export const FONT = { min: 16, max: 32, step: 2, normal: 20 };

type MoreSheetProps = {
  ref: Ref<HTMLDialogElement>;
  font: number;
  setFont: (size: number) => void;
  /** Null on a screen too narrow for two columns. */
  columns: Switch | null;
  easier: Switch;
  /** No easiest one where the stored shapes are not right. */
  capo: { now: number; easiest: number | null; use: (capo: number) => void };
  tempo: Tempo;
  sound: Switch;
  /** On: a capo step keeps the shapes and moves the sound. Off: the other way round. */
  shapes: Switch;
  /** Null for a song without chords. */
  openChords: (() => void) | null;
  hideControls: () => void;
  /** More rows. */
  children: ReactNode;
};

export function MoreSheet({ ref, font, setFont, columns, easier, capo, tempo, sound, shapes, openChords, hideControls, children }: MoreSheetProps) {
  const easiest = capo.easiest ?? 0;
  return (
    <Sheet ref={ref} title="More">
      <div className="divide-y divide-line">
        {openChords && (
          <Row name="Diagrams" help="Or tap a chord in the song.">
            <button type="button" className="button font-normal" aria-haspopup="dialog" onClick={openChords}>Chords</button>
          </Row>
        )}
        {openChords && (
          <Row name="Easier chords" help="G7 becomes G. A chord stays when its plain form is harder.">
            <SwitchButton name="Easier chords" {...easier} />
          </Row>
        )}
        {openChords && capo.easiest !== null && (
          <Row name="Easiest capo" help="Easier shapes for the same sound.">
            {capo.easiest === capo.now ? (
              <p className="text-dim">In use now</p>
            ) : (
              <button type="button" className="button font-normal" onClick={() => capo.use(easiest)}>
                {capo.easiest ? `Use capo ${capo.easiest}` : "Use no capo"}
              </button>
            )}
          </Row>
        )}
        {openChords && (
          <Row name="Capo keeps my shapes" help={shapes.on ? "A capo raises the sound and the chords stay." : "Now a capo keeps the sound and the chords change."}>
            <SwitchButton name="Capo keeps my shapes" {...shapes} />
          </Row>
        )}
        <TempoRows {...tempo} />
        <Row name="Beat sound" help={sound.on ? "No sound? A phone on silent mutes it. The dots still show the beat." : undefined}>
          <SwitchButton name="Beat sound" {...sound} />
        </Row>
        <Row name="Text size">
          <Stepper name="Text" lessLabel="Smaller text" moreLabel="Larger text" atMin={font === FONT.min} atMax={font === FONT.max} less={() => setFont(font - FONT.step)} more={() => setFont(font + FONT.step)}>
            <span className="text-lg font-bold">{font}</span>
          </Stepper>
        </Row>
        {columns && (
          <Row name="Two columns" help="Swipe sideways to turn the page.">
            <SwitchButton name="Two columns" {...columns} />
          </Row>
        )}
        {children}
        <Row name="Controls" help="A tap on the song hides them and brings them back.">
          <button type="button" className="button font-normal" onClick={hideControls}>Hide controls</button>
        </Row>
      </div>
    </Sheet>
  );
}
