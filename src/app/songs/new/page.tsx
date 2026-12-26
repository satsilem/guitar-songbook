import type { Metadata } from "next";
import { SongForm } from "@/components/SongForm";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Add song" };

export default async function NewSongPage() {
  await requireSession();
  return <SongForm song={null} />;
}
