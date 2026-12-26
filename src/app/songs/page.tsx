import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SongList } from "@/components/SongList";
import { requireSession } from "@/lib/auth";
import { listSongs } from "@/lib/songs";
import { signOutAction } from "./actions";

export const metadata: Metadata = { title: "Songs" };

export default async function SongsPage() {
  await requireSession();
  const songs = await listSongs();

  return (
    <main className="mx-auto max-w-3xl px-4 pt-6 pb-16">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Songs</h1>
        <div className="flex gap-2">
          <Link href="/progressions" className="button">Learn</Link>
          <Link href="/lists" className="button">Lists</Link>
          <Link href="/songs/new" className="button button-main">Add song</Link>
        </div>
      </header>

      {/* It reads the address, which the server knows too: the first paint is filtered. */}
      <Suspense>
        <SongList songs={songs} />
      </Suspense>

      <footer className="mt-10 flex flex-wrap gap-2">
        <a href="/songs/export" download className="button font-normal text-dim">Export</a>
        <Link href="/songs/import" className="button font-normal text-dim">Import</Link>
        <form action={signOutAction} className="ml-auto">
          <button className="button font-normal text-dim">Sign out</button>
        </form>
        <p className="w-full text-sm text-dim">An export may hold copyrighted lyrics, so keep the file for yourself.</p>
      </footer>
    </main>
  );
}
