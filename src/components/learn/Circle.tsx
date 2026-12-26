import Link from "next/link";
import { keyName, litWedges, relativeMinor, RING, signature } from "@/lib/circle";

const SIZE = 360;
const RINGS = [
  { from: 130, to: 180, keyAt: (major: string) => major, text: "text-[1.375rem] font-bold" },
  { from: 80, to: 130, keyAt: relativeMinor, text: "text-[1.0625rem] font-semibold" },
];

const at = (radius: number, degrees: number) => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return `${(SIZE / 2 + radius * Math.cos(angle)).toFixed(2)} ${(SIZE / 2 + radius * Math.sin(angle)).toFixed(2)}`;
};
const wedge = (from: number, to: number, middle: number) =>
  `M${at(from, middle - 15)}L${at(to, middle - 15)}A${to} ${to} 0 0 1 ${at(to, middle + 15)}L${at(from, middle + 15)}A${from} ${from} 0 0 0 ${at(from, middle - 15)}Z`;

/** The circle of fifths. Every wedge is a link that picks its key, and the keys that go with it light up. */
export function Circle({ picked }: { picked: string }) {
  const lit = litWedges(picked);
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="Circle of fifths" className="mx-auto block w-full max-w-md touch-manipulation select-none">
      {RINGS.map(({ from, to, keyAt, text }) =>
        RING.map(keyAt).map((key, step) => {
          const [x, y] = at((from + to) / 2, step * 30).split(" ");
          const isPicked = key === picked;
          return (
            // Replaces, so one step back leaves the circle however many keys were tried.
            <Link key={key} href={`/circle?key=${encodeURIComponent(key)}`} replace scroll={false} prefetch={false} data-lit={lit.includes(key) ? "" : undefined}
              aria-label={`${keyName(key)}, ${signature(key)}`} aria-current={isPicked ? "true" : undefined} className="group outline-none">
              <path d={wedge(from, to, step * 30)} strokeWidth="2" pointerEvents="fill" className={`stroke-stage ${isPicked ? "fill-chord" : lit.includes(key) ? "fill-line" : "fill-panel"}`} />
              <path d={wedge(from + 4, to - 4, step * 30)} strokeWidth="3" className="pointer-events-none fill-none stroke-none group-focus-visible:stroke-ink" />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className={`pointer-events-none ${text} ${isPicked ? "fill-stage" : lit.includes(key) ? "fill-chord" : "fill-dim"}`}>{key}</text>
            </Link>
          );
        }),
      )}
    </svg>
  );
}
