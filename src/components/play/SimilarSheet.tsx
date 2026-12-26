import Link from "next/link";
import { similarSongsAction } from "@/app/songs/actions";
import { searchUrl } from "@/lib/similar";
import type { Song } from "@/lib/songs";
import { LoadedSheet } from "./LoadedSheet";

/** Songs of the library played like this one, and a way to look for new ones. */
export function SimilarSheet({ song }: { song: Song }) {
  return (
    <LoadedSheet title="Similar songs" button="Find" load={() => similarSongsAction(song.id)}>
      {(similar) => (
        <>
          {similar.length === 0 && <p>No song in your library is close enough to this one yet.</p>}
          <ul className="divide-y divide-line">
            {similar.map(({ id, title, artist, reason }) => (
              <li key={id}>
                <Link href={`/songs/${id}`} prefetch={false} className="block py-3">
                  <span className="block text-lg font-semibold">{title}</span>
                  {artist && <span className="block text-dim">{artist}</span>}
                  <span className="block text-sm text-chord">{reason}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-line pt-3">
            <a href={searchUrl(song.title, song.artist)} target="_blank" rel="noopener noreferrer" className="button font-normal">Look for new songs on Google</a>
            <p className="mt-2 text-sm text-dim">Google gets the title and the artist, only when you tap this.</p>
          </div>
        </>
      )}
    </LoadedSheet>
  );
}
