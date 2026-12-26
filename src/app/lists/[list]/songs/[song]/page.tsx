import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Player } from "@/components/Player";
import { requireSession } from "@/lib/auth";
import { getListEntry } from "@/lib/lists";

export const metadata: Metadata = { title: "Play" };

export default async function PlayInListPage({ params }: PageProps<"/lists/[list]/songs/[song]">) {
  await requireSession();
  const { list, song } = await params;
  const entry = await getListEntry(list, song);
  if (!entry) notFound();
  return <Player key={entry.id} song={entry.song} target={{ entry: entry.id }} place={entry.place} />;
}
