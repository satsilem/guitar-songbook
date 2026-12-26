import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Player } from "@/components/Player";
import { requireSession } from "@/lib/auth";
import { getSong } from "@/lib/songs";

export const metadata: Metadata = { title: "Play" };

export default async function PlayPage({ params }: PageProps<"/songs/[id]">) {
  await requireSession();
  const song = await getSong((await params).id);
  if (!song) notFound();
  return <Player key={song.id} song={song} target={{ song: song.id }} />;
}
