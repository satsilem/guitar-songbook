import Link from "next/link";
import type { ComponentProps, Ref } from "react";
import { keepTempoAction } from "@/app/songs/actions";
import { orElse } from "@/lib/offline";
import type { PlayPatch, PlaySettings } from "@/lib/song-rules";
import type { Song } from "@/lib/songs";
import { ChordSheet } from "./ChordSheet";
import { ListsSheet } from "./ListsSheet";
import { MoreSheet } from "./MoreSheet";
import { Row } from "./Row";
import { SimilarSheet } from "./SimilarSheet";
import type { SongChords } from "./songChords";
import type { Bar } from "./useBar";

type SheetsProps = Pick<ComponentProps<typeof MoreSheet>, "font" | "setFont" | "columns" | "sound" | "shapes"> & {
  bar: Bar;
  more: Ref<HTMLDialogElement>;
  diagrams: Ref<HTMLDialogElement>;
  song: Song;
  /** The list it is played from. */
  listId: string | null;
  play: PlaySettings;
  set: (patch: PlayPatch) => void;
  chords: SongChords;
  bpm: number;
};

/** The panels that open over the song. */
export function Sheets({ bar, more, diagrams, song, listId, play, set, chords, bpm, ...device }: SheetsProps) {
  return (
    <>
      <MoreSheet
        ref={more}
        {...device}
        easier={{ on: play.play_simplify, set: (on) => set({ play_simplify: on }) }}
        capo={{ now: play.play_capo, easiest: chords.easiestCapo, use: (capo) => set({ play_capo: capo }) }}
        tempo={{ bpm, own: song.tempo_bpm, set: (next) => set({ play_tempo: next === song.tempo_bpm ? null : next }), keep: (kept) => orElse(keepTempoAction(song.id, kept).then(() => true), false) }}
        openChords={chords.chords.length > 0 ? () => bar.openChords("") : null}
        hideControls={() => bar.show(false)}
      >
        <Row name="Lists" help="The lists this song is in.">
          <ListsSheet songId={song.id} playing={listId} />
        </Row>
        <Row name="Similar songs" help="With the same chords, or the same pattern in any key.">
          <SimilarSheet song={song} />
        </Row>
        <Row name="Print" help="A clean page, on paper or as a PDF.">
          <Link href={`${listId ? `/lists/${listId}` : ""}/songs/${song.id}/print`} prefetch={false} className="button font-normal">Print page</Link>
        </Row>
      </MoreSheet>
      <ChordSheet ref={diagrams} chords={chords.chords} picked={bar.picked} drawings={chords.drawings} />
    </>
  );
}
