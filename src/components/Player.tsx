"use client";

import { useRef, useState } from "react";
import { beatsPerBar } from "@/lib/beat";
import type { Place } from "@/lib/lists";
import { TO_CHECK, type PlayTarget } from "@/lib/song-rules";
import type { Song } from "@/lib/songs";
import { BeatDots } from "./play/BeatDots";
import { CheckButton } from "./play/CheckButton";
import { LessonNotes } from "./play/LessonNotes";
import { NextLink } from "./play/ListNav";
import { useMedia, usePlay, useStored, useSessionRenewal, useWakeLock } from "./play/hooks";
import { FONT } from "./play/MoreSheet";
import { HiddenBar, PlayBar } from "./play/PlayBar";
import { Sheets } from "./play/Sheets";
import { songChords } from "./play/songChords";
import { SongHead } from "./play/SongHead";
import { useAutoScroll } from "./play/useAutoScroll";
import { useBar } from "./play/useBar";
import { useBeat } from "./play/useBeat";
import { usePages } from "./play/usePages";
import { SongText } from "./SongText";

type PlayerProps = {
  /** With the play settings to start from. */
  song: Song;
  target: PlayTarget;
  /** Where the song stands in the list it is played from. */
  place?: Place | null;
};

/** Give it a `key` for each target: nothing of one song may reach the next. */
export function Player({ song, target, place = null }: PlayerProps) {
  const { play, set, saved } = usePlay(target, song);
  const listId = place?.list.id ?? null;
  const [storedFont, setFont] = useStored("gsa-font", String(FONT.normal));
  const font = Math.min(FONT.max, Math.max(FONT.min, Number(storedFont) || FONT.normal));
  const awake = useWakeLock();

  const [storedColumns, setColumns] = useStored("gsa-columns", "");
  const roomForTwo = useMedia("(min-width: 48rem)");
  const wide = useMedia("(min-width: 64rem)");
  const columns = roomForTwo && (storedColumns ? storedColumns === "on" : wide);
  const box = useRef<HTMLElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const pages = usePages(box, end, columns);

  const [speed, setSpeed] = useState(0);
  const lastSpeed = useRef(2);
  useAutoScroll(speed, columns ? box : null, () => setSpeed(0));

  const [sound, setSound] = useStored("gsa-beat-sound", "off");
  const [capoKeeps, setCapoKeeps] = useStored("gsa-capo-keeps", "sound");
  const keepShapes = capoKeeps === "shapes";
  const bpm = play.play_tempo ?? song.tempo_bpm ?? 80;
  const perBar = beatsPerBar(song.time_signature);
  const beat = useBeat(bpm, perBar, sound === "on");

  const { controls, more, diagrams, ...bar } = useBar(listId);
  const chords = songChords(song, play);

  useSessionRenewal();

  function scroll(next: number) {
    if (next > 0) lastSpeed.current = next;
    setSpeed(next);
  }
  const toggleScroll = () => scroll(speed ? 0 : lastSpeed.current);
  function changeSound(on: boolean) {
    if (on) beat.allowSound();
    setSound(on ? "on" : "off");
  }

  const notes = song.notes && <LessonNotes notes={song.notes} />;

  return (
    <>
      <main ref={box} className={columns ? "song-pages" : "mx-auto max-w-4xl px-4 pt-3 pb-52 md:pb-32"}>
        <SongHead song={song} place={place} chords={chords} awake={awake} saved={saved} set={set} />
        {!columns && notes}
        {/* The keyboard has Controls, Hide controls and Chords for this. */}
        <article data-testid="song" className="song-play mt-6" style={{ fontSize: font }} onClick={bar.tapSong}>
          <SongText body={song.body} songKey={song.original_key} shift={chords.shift} simplify={play.play_simplify} />
        </article>
        {columns && notes}
        <CheckButton songId={song.id} tagged={song.tags.includes(TO_CHECK)} inList={place !== null} />
        <NextLink place={place} className="mt-6 break-inside-avoid py-2">Next: {place?.next?.title}</NextLink>
        <div ref={end} className="h-px" />
        {columns && Array.from({ length: pages }, (_, page) => (
          <div key={page} className="page-stop" style={{ "--page": page } as React.CSSProperties} />
        ))}
      </main>

      {beat.running && <BeatDots count={perBar} lit={beat.beat} upright={columns} />}
      <div ref={controls}>
        {bar.shown ? (
          <PlayBar song={song} play={play} set={set} keepShapes={keepShapes} speed={speed} scroll={scroll} toggleScroll={toggleScroll} beating={beat.running} toggleBeat={beat.toggle} openMore={bar.openMore} />
        ) : (
          <HiddenBar speed={speed} toggleScroll={toggleScroll} show={() => bar.show(true)} next={<NextLink place={place}>Next</NextLink>} />
        )}
      </div>
      <Sheets
        bar={bar}
        more={more}
        diagrams={diagrams}
        song={song}
        listId={listId}
        play={play}
        set={set}
        chords={chords}
        bpm={bpm}
        font={font}
        setFont={(size) => setFont(String(size))}
        columns={roomForTwo ? { on: columns, set: (on) => setColumns(on ? "on" : "off") } : null}
        shapes={{ on: keepShapes, set: (on) => setCapoKeeps(on ? "shapes" : "sound") }}
        sound={{ on: sound === "on", set: changeSound }}
      />
    </>
  );
}
