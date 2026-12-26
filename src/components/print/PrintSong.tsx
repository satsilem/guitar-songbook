import { ChordDiagram } from "@/components/play/ChordDiagram";
import { songChords } from "@/components/play/songChords";
import { SongText } from "@/components/SongText";
import { printLabel } from "@/lib/chords";
import type { PrintOptions } from "@/lib/print";
import { shapeFor } from "@/lib/shapes";
import type { Song } from "@/lib/songs";

/** A song on paper, as it was last played. `place` is where it stands in a list. */
export type Sheet = { song: Song; place: { name: string; number: number; of: number } | null };

export function PrintSong({ sheet: { song, place }, options }: { sheet: Sheet; options: PrintOptions }) {
  const { shift, chords, easier, drawings } = songChords(song, song);
  const tempo = song.play_tempo ?? song.tempo_bpm;
  const facts = [printLabel(song), song.style, song.time_signature, tempo && `${tempo} bpm`, easier > 0 && "easier chords"];
  const boxes = options.diagrams && drawings
    ? chords.flatMap((name) => {
        const found = shapeFor(name);
        return found ? [{ name, ...found }] : [];
      })
    : [];
  return (
    <article className="sheet-song">
      <header className="sheet-head">
        {place && <p className="text-[0.8em] text-dim">{place.name} · {place.number} of {place.of}</p>}
        <h1 className="text-[1.6em] leading-tight font-bold">{song.title}</h1>
        {song.artist && <p>{song.artist}</p>}
        <p className="mt-1 font-semibold">{facts.filter(Boolean).join(" · ")}</p>
      </header>
      {boxes.length > 0 && (
        <ul className="sheet-chords" aria-label="Chords">
          {boxes.map(({ name, shape, bass }) => (
            <li key={name}>
              <p className="text-center text-[0.85em] leading-tight font-bold">
                {name}
                {bass && <span className="font-normal"> (bass {bass})</span>}
              </p>
              <ChordDiagram name={name} shape={shape} />
            </li>
          ))}
        </ul>
      )}
      {options.diagrams && !drawings && <p className="mt-2 text-dim print:hidden">No finger drawings for this tuning.</p>}
      {options.notes && song.notes && <p className="mt-4 whitespace-pre-wrap" data-testid="notes">{song.notes}</p>}
      <div className="sheet-body" data-columns={options.columns}>
        <SongText body={song.body} songKey={song.original_key} shift={shift} simplify={song.play_simplify} />
      </div>
    </article>
  );
}
