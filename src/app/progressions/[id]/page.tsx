import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Practice } from "@/components/learn/Practice";
import { requireSession } from "@/lib/auth";
import { barChords, PROGRESSIONS, startKey } from "@/lib/progressions";
import { songsWith } from "@/lib/similar";
import { getLikenesses } from "@/lib/songs";

type Props = PageProps<"/progressions/[id]">;

const find = async (params: Props["params"]) => {
  const { id } = await params;
  return PROGRESSIONS.find((progression) => progression.id === id);
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await find(params))?.name ?? "Progressions" };
}

export default async function ProgressionPage({ params }: Props) {
  await requireSession();
  const progression = await find(params);
  if (!progression) notFound();
  const key = startKey(progression); // any key finds the same songs
  const songs = songsWith(barChords(progression, key, false), key, await getLikenesses());
  return (
    <main className="mx-auto max-w-3xl px-4 pt-3 pb-16">
      <nav className="mb-3">
        <Link href="/progressions" className="button font-normal">Learn</Link>
      </nav>
      <p className="text-sm font-semibold text-dim">{progression.style}</p>
      <h1 className="text-3xl font-bold">{progression.name}</h1>
      <p className="mb-4 text-dim">{progression.heard}</p>
      <Practice key={progression.id} progression={progression} />
      {songs.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-xl font-bold">In your songs</h2>
          <ul className="border-t border-line">
            {songs.map(({ id, title }) => (
              <li key={id} className="border-b border-line">
                <Link href={`/songs/${id}`} prefetch={false} className="block py-3 text-lg font-semibold">{title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
