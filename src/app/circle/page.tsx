import type { Metadata } from "next";
import Link from "next/link";
import { Circle } from "@/components/learn/Circle";
import { ChordBox } from "@/components/play/ChordBoxes";
import { requireSession } from "@/lib/auth";
import { circleKey, keyName, signature, sixChords } from "@/lib/circle";

export const metadata: Metadata = { title: "Circle of fifths" };

export default async function CirclePage({ searchParams }: PageProps<"/circle">) {
  await requireSession();
  const key = circleKey((await searchParams).key);
  return (
    <main className="mx-auto max-w-3xl px-4 pt-3 pb-16">
      <nav className="mb-3">
        <Link href="/progressions" className="button font-normal">Learn</Link>
      </nav>
      <h1 className="text-3xl font-bold">Circle of fifths</h1>
      <p className="mb-4 text-dim">Tap a key. The six that light up are the chords that go together in it. Minor keys are inside.</p>
      <Circle picked={key} />
      <h2 className="mt-6 text-2xl font-bold">{keyName(key)}</h2>
      <p className="mb-3 text-dim">{signature(key)}</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
        {sixChords(key).map(({ numeral, chord }) => (
          <li key={numeral}><ChordBox name={chord} title={numeral} /></li>
        ))}
      </ul>
      <p className="mt-6">
        <Link href={`/progressions?key=${encodeURIComponent(key)}`} className="button">Progressions in {key}</Link>
      </p>
    </main>
  );
}
