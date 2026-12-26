import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintSheet } from "@/components/print/PrintSheet";
import { getSession, requireSession } from "@/lib/auth";
import { getListSongs } from "@/lib/lists";
import { printOptions } from "@/lib/print";

type Props = PageProps<"/lists/[list]/print">;

/** The title names the PDF. It is made beside the page, so it checks the session itself. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = (await getSession()) && (await getListSongs((await params).list));
  return { title: found ? { absolute: found.list.name } : "Print" };
}

export default async function PrintListPage({ params, searchParams }: Props) {
  await requireSession();
  const found = await getListSongs((await params).list);
  if (!found) notFound();
  const { list, songs } = found;
  const sheets = songs.map((song, i) => ({ song, place: { name: list.name, number: i + 1, of: songs.length } }));
  return <PrintSheet name={list.name} sheets={sheets} note={list.note} options={printOptions(await searchParams)} path={`/lists/${list.id}/print`} back={`/lists/${list.id}`} />;
}
