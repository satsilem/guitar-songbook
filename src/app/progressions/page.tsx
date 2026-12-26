import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { keysFor, numeralsOf, PROGRESSIONS } from "@/lib/progressions";

export const metadata: Metadata = { title: "Progressions" };

const STYLES = [...new Set(PROGRESSIONS.map(({ style }) => style))];

export default async function ProgressionsPage({ searchParams }: PageProps<"/progressions">) {
  await requireSession();
  // From the circle comes a key, for the progressions of its kind: a major key fits no minor one.
  const { key } = await searchParams;
  const inKey = (minor: boolean) => (typeof key === "string" && keysFor(minor).includes(key) ? `?key=${encodeURIComponent(key)}` : "");
  const isKey = Boolean(inKey(false) || inKey(true));
  return (
    <main className="mx-auto max-w-3xl px-4 pt-3 pb-16">
      <nav className="mb-3 flex justify-between gap-4">
        <Link href="/songs" className="button font-normal">Songs</Link>
        <Link href={isKey ? `/circle?key=${encodeURIComponent(String(key))}` : "/circle"} className="button font-normal">Circle of fifths</Link>
      </nav>
      <h1 className="text-3xl font-bold">Progressions</h1>
      <p className="mb-4 text-dim">Chords that go well together, one a bar, in any key.{isKey && ` The ${inKey(true) ? "minor" : "major"} ones open in ${key}.`}</p>
      <details className="mb-6 rounded-lg border border-line bg-panel px-4">
        <summary className="min-h-12 cursor-pointer content-center font-semibold">How to read the numerals</summary>
        <p className="pb-3" data-testid="numerals-help">
          A numeral is the place of a chord, counted from the home chord on the major scale. In G that is G A B C D E F#: I is G, V is D.
          Small letters are minor chords: vi is Em. A b in front is one fret lower: bVII is F. Minor keys count the same way: in Am, bVI is F. A 7
          adds a seventh: V7 is D7. Imaj7 is Gmaj7, a softer one.
        </p>
      </details>
      {STYLES.map((style) => (
        <section key={style} className="mb-8">
          <h2 className="mb-2 text-xl font-bold">{style}</h2>
          <ul className="border-t border-line">
            {PROGRESSIONS.filter((progression) => progression.style === style).map((progression) => (
              <li key={progression.id} className="border-b border-line">
                <Link href={`/progressions/${progression.id}${inKey(progression.minor)}`} className="block py-3">
                  <span className="block text-lg font-semibold">{progression.name}</span>
                  <span className="block font-bold text-chord [word-spacing:0.25em]">{numeralsOf(progression, progression.seventhsFirst).join(" ")}</span>
                  <span className="block text-sm text-dim">{progression.heard}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
