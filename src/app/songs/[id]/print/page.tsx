import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintSheet } from "@/components/print/PrintSheet";
import { getSession, requireSession } from "@/lib/auth";
import { printOptions } from "@/lib/print";
import { getSong } from "@/lib/songs";

type Props = PageProps<"/songs/[id]/print">;

/** The title names the PDF. It is made beside the page, so it checks the session itself. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const song = (await getSession()) && (await getSong((await params).id));
  return { title: song ? { absolute: song.title } : "Print" };
}

export default async function PrintSongPage({ params, searchParams }: Props) {
  await requireSession();
  const song = await getSong((await params).id);
  if (!song) notFound();
  const play = `/songs/${song.id}`;
  return <PrintSheet sheets={[{ song, place: null }]} options={printOptions(await searchParams)} path={`${play}/print`} back={play} />;
}
