import type { ReactNode } from "react";
import { shapeFor } from "@/lib/shapes";
import { ChordDiagram } from "./ChordDiagram";

/** The shapes of some chords, with one of them marked. */
export function ChordBoxes({ chords, picked = "" }: { chords: string[]; picked?: string }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
      {chords.map((name) => (
        <li key={name} data-picked={name === picked ? "" : undefined}>
          <ChordBox name={name} picked={name === picked} />
        </li>
      ))}
    </ul>
  );
}

/** `title` goes above the name. */
export function ChordBox({ name, picked = false, title }: { name: string; picked?: boolean; title?: ReactNode }) {
  const found = shapeFor(name);
  return (
    <div className={`h-full rounded-lg border bg-panel p-3 ${picked ? "border-chord" : "border-line"}`}>
      {title && <p className="text-sm text-dim">{title}</p>}
      <h3 className="text-lg font-bold text-chord">
        {name}
        {found?.bass && <span className="ml-2 text-sm font-normal text-ink">bass {found.bass}</span>}
      </h3>
      {found ? <ChordDiagram name={name} shape={found.shape} /> : <p className="mt-2 text-sm text-dim">No shape stored for {name}</p>}
    </div>
  );
}
