import Link from "next/link";
import type { Place } from "@/lib/lists";
import { listenUrl, type PlayPatch } from "@/lib/song-rules";
import type { Song } from "@/lib/songs";
import { ListNav } from "./ListNav";
import type { SongChords } from "./songChords";
import { StarButton } from "./StarButton";

type SongHeadProps = {
  song: Song;
  place: Place | null;
  chords: SongChords;
  awake: boolean;
  saved: boolean;
  set: (patch: PlayPatch) => void;
};

/** Everything above the first line of the song. */
export function SongHead({ song, place, chords, awake, saved, set }: SongHeadProps) {
  return (
    <>
      {place ? (
        <ListNav songId={song.id} place={place} />
      ) : (
        <nav className="mb-3 flex justify-between">
          <Link href="/songs" className="button font-normal">Songs</Link>
          <Link href={`/songs/${song.id}/edit`} className="button font-normal">Edit</Link>
        </nav>
      )}
      <h1 className="text-3xl leading-tight font-bold text-balance">{song.title}</h1>
      {song.artist && <p className="text-dim">{song.artist}</p>}
      <p className="mt-2" role="status">
        {chords.label.split(/(capo \d+)/).map((part, i) => (i % 2 ? <span key={i} className="capo">{part}</span> : part))}
        {chords.easier > 0 && `, ${chords.easier} easier`}
      </p>
      <p className="text-dim">
        {[song.time_signature, song.tempo_bpm && `${song.tempo_bpm} bpm`].filter(Boolean).join(", ")}
      </p>
      {song.style && <p data-testid="style">{song.style}</p>}
      <a href={listenUrl(song)} target="_blank" rel="noopener noreferrer" className="button mt-3 mr-2 font-normal">
        {song.youtube_url ? "Play on YouTube" : "Find on YouTube"}
      </a>
      <StarButton songId={song.id} starred={song.starred} />
      {!awake && <p className="mt-2 text-alert">The screen may sleep on this device.</p>}
      {!saved && <p className="mt-2 text-alert">No connection: the last change is not saved.</p>}
      {chords.changed && (
        <button type="button" className="button mt-3 font-normal" onClick={() => set({ play_transpose: 0, play_capo: song.capo })}>
          Back to the original
        </button>
      )}
    </>
  );
}
