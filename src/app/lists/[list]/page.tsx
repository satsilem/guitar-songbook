import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteListAction } from "@/app/lists/actions";
import { DeleteButton } from "@/components/DeleteButton";
import { ListEntries } from "@/components/ListEntries";
import { ListForm } from "@/components/ListForm";
import { SetInListButton } from "@/components/SetInListButton";
import { requireSession } from "@/lib/auth";
import { narrow } from "@/lib/find";
import { getList } from "@/lib/lists";
import { listSongs } from "@/lib/songs";

export const metadata: Metadata = { title: "List" };

const MOST = 20; // songs offered at once

export default async function ListPage({ params, searchParams }: PageProps<"/lists/[list]">) {
  await requireSession();
  const list = await getList((await params).list);
  if (!list) notFound();
  const q = String((await searchParams).q ?? "");
  const inList = new Set(list.entries.map((entry) => entry.song_id));
  const others = narrow(await listSongs(), { q }).filter((song) => !inList.has(song.id));

  return (
    <main className="mx-auto max-w-3xl px-4 pt-3 pb-16">
      <nav className="mb-3 flex justify-between">
        <Link href="/lists" className="button font-normal">Lists</Link>
        {list.entries.length > 0 && <Link href={`/lists/${list.id}/print`} prefetch={false} className="button font-normal">Print list</Link>}
      </nav>
      <h1 className="text-3xl font-bold text-balance">{list.name}</h1>
      {list.note && <p className="mt-2 whitespace-pre-wrap">{list.note}</p>}

      <section className="mt-6" aria-label="Songs in this list">
        {list.entries.length === 0 && <p className="text-dim">No songs in this list yet. Add the first one below.</p>}
        {list.entries.length > 0 && <ListEntries listId={list.id} entries={list.entries} />}
      </section>

      <section className="mt-10" aria-labelledby="add">
        <h2 id="add" className="mb-3 text-xl font-bold">Add songs</h2>
        <search>
          <form action={`/lists/${list.id}`} className="mb-3 flex gap-2">
            <input className="field" type="search" name="q" defaultValue={q} aria-label="Search songs" placeholder="Title, artist or style" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
            <button className="button">Search</button>
          </form>
        </search>
        {others.length === 0 && <p className="text-dim">{q ? "No other song matches." : "Every song is in this list."}</p>}
        <ul>
          {others.slice(0, MOST).map((song) => (
            <li key={song.id} className="flex flex-wrap items-center gap-x-4 border-b border-line py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{song.title}</span>
                {song.artist && <span className="block text-dim">{song.artist}</span>}
              </span>
              <SetInListButton listId={list.id} songId={song.id} on name={`Add ${song.title}`}>Add</SetInListButton>
            </li>
          ))}
        </ul>
        {others.length > MOST && <p className="mt-3 text-dim">{others.length - MOST} more. Search to find them.</p>}
      </section>

      <details className="mt-10 rounded-lg border border-line px-4">
        <summary className="min-h-12 cursor-pointer content-center font-semibold">Name and note</summary>
        <ListForm key={list.id} list={{ id: list.id, name: list.name, note: list.note }} />
      </details>
      <div className="mt-6 flex">
        <DeleteButton kind="list" name={list.name} help="The songs stay in your library. The order and the keys kept in this list are lost." action={deleteListAction.bind(null, list.id)} />
      </div>
    </main>
  );
}
