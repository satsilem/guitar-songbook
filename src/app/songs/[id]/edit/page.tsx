import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SongForm } from "@/components/SongForm";
import { requireSession } from "@/lib/auth";
import { countListsOf, playPath } from "@/lib/lists";
import { getSong } from "@/lib/songs";

export const metadata: Metadata = { title: "Edit song" };

export default async function EditSongPage({ params, searchParams }: PageProps<"/songs/[id]/edit">) {
  await requireSession();
  const song = await getSong((await params).id);
  if (!song) notFound();
  const { list } = await searchParams;
  const listId = typeof list === "string" ? list : null;
  const [lists, back] = await Promise.all([countListsOf(song.id), playPath(song.id, listId)]);
  return <SongForm song={song} lists={lists} listId={listId} back={back} />;
}
