import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintSheet } from "@/components/print/PrintSheet";
import { getSession, requireSession } from "@/lib/auth";
import { getListEntry } from "@/lib/lists";
import { printOptions } from "@/lib/print";

type Props = PageProps<"/lists/[list]/songs/[song]/print">;

/** The title names the PDF. It is made beside the page, so it checks the session itself. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { list, song } = await params;
  const entry = (await getSession()) && (await getListEntry(list, song));
  return { title: entry ? { absolute: entry.song.title } : "Print" };
}

export default async function PrintSongInListPage({ params, searchParams }: Props) {
  await requireSession();
  const { list, song } = await params;
  const entry = await getListEntry(list, song);
  if (!entry) notFound();
  const { place } = entry;
  const play = `/lists/${place.list.id}/songs/${entry.song.id}`;
  const sheet = { song: entry.song, place: { name: place.list.name, number: place.number, of: place.of } };
  return <PrintSheet sheets={[sheet]} options={printOptions(await searchParams)} path={`${play}/print`} back={play} />;
}
