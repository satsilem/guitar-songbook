import type { Metadata } from "next";
import Link from "next/link";
import { ListForm } from "@/components/ListForm";
import { requireSession } from "@/lib/auth";
import { getLists } from "@/lib/lists";

export const metadata: Metadata = { title: "Lists" };

export default async function ListsPage() {
  await requireSession();
  const lists = await getLists();
  return (
    <main className="mx-auto max-w-3xl px-4 pt-3 pb-16">
      <nav className="mb-3">
        <Link href="/songs" className="button font-normal">Songs</Link>
      </nav>
      <h1 className="mb-5 text-3xl font-bold">Lists</h1>
      {lists.length === 0 && <p className="pb-6 text-dim">No lists yet. Make one for a lesson, or for songs you play together.</p>}
      {lists.length > 0 && (
        <ul className="mb-8 border-t border-line">
          {lists.map((list) => (
            <li key={list.id} className="border-b border-line">
              <Link href={`/lists/${list.id}`} className="flex min-h-16 items-center justify-between gap-4 py-3">
                <span className="min-w-0 text-xl font-semibold">{list.name}</span>
                <span className="shrink-0 text-dim">{list.songs === 1 ? "1 song" : `${list.songs} songs`}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ListForm list={null} />
    </main>
  );
}
