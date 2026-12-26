import Link from "next/link";
import type { ReactNode } from "react";
import type { Place } from "@/lib/lists";

// Replaces the history entry, so Back returns to the list. Not fetched ahead: the song may get a new key meanwhile.
const STEP = { replace: true, prefetch: false } as const;
const inList = (place: Place, songId: string) => `/lists/${place.list.id}/songs/${songId}`;

/** The top line of a song played from a list. One line at any length of the name, so the buttons stay in reach. */
export function ListNav({ songId, place }: { songId: string; place: Place }) {
  const arrow = (name: string, sign: string, to: Place["next"]) =>
    to ? (
      <Link href={inList(place, to.song_id)} {...STEP} className="button px-0 text-2xl" aria-label={`${name}: ${to.title}`}>{sign}</Link>
    ) : (
      <button type="button" className="button px-0 text-2xl" aria-label={name} disabled>{sign}</button>
    );
  return (
    <nav aria-label="List" className="mb-3 flex items-center gap-2">
      <Link href={`/lists/${place.list.id}`} className="button block min-w-0 truncate font-normal leading-[2.875rem]">{place.list.name}</Link>
      <Link href={`/songs/${songId}/edit?list=${place.list.id}`} className="button mr-auto font-normal">Edit</Link>
      {arrow("Previous", "‹", place.previous)}
      <span className="shrink-0 text-dim">{place.number} of {place.of}</span>
      {arrow("Next", "›", place.next)}
    </nav>
  );
}

/** A button to the next song of the list. Nothing outside a list and at its last song. */
export function NextLink({ place, className = "", children }: { place: Place | null; className?: string; children: ReactNode }) {
  if (!place?.next) return null;
  return <Link href={inList(place, place.next.song_id)} {...STEP} className={`button font-normal ${className}`}>{children}</Link>;
}
