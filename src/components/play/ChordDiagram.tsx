import type { Shape } from "@/lib/shapes";

const LEFT = 26;
const TOP = 26;
const STRING = 16; // between strings
const FRET = 22; // between frets
const ROWS = 4;

/** A chord box: the thickest string on the left, finger numbers in the dots. */
export function ChordDiagram({ name, shape: { frets, fingers } }: { name: string; shape: Shape }) {
  const highest = Math.max(...frets.map(Number));
  const lowest = Math.min(...frets.filter((fret) => fret !== null && fret > 0).map(Number));
  const first = highest > ROWS ? lowest : 1; // the fret at the top of the box
  const x = (string: number) => LEFT + string * STRING;
  const y = (fret: number) => TOP + (fret - first + 0.5) * FRET;
  const spoken = frets.map((fret) => fret ?? "x").join(" ");

  // A finger over several strings is drawn as one bar.
  const bars = [1, 2, 3, 4].flatMap((finger) => {
    const strings = fingers.flatMap((used, string) => (used === finger ? [string] : []));
    return strings.length > 1 ? [{ finger, from: strings[0], to: strings.at(-1)!, fret: frets[strings[0]]! }] : [];
  });

  return (
    <svg viewBox="0 0 122 122" role="img" aria-label={`${name}, frets ${spoken}`} className="w-full">
      <g className="stroke-dim" strokeWidth="1">
        {frets.map((_, string) => <line key={string} x1={x(string)} x2={x(string)} y1={TOP} y2={TOP + ROWS * FRET} />)}
        {Array.from({ length: ROWS + 1 }, (_, row) => (
          <line key={row} x1={x(0)} x2={x(5)} y1={TOP + row * FRET} y2={TOP + row * FRET} />
        ))}
      </g>
      {first === 1 ? (
        <line x1={x(0) - 1} x2={x(5) + 1} y1={TOP} y2={TOP} className="stroke-ink" strokeWidth="4" />
      ) : (
        <text x={x(0) - 11} y={y(first) + 4} textAnchor="end" className="fill-ink text-[12px] font-semibold">{first}</text>
      )}
      {bars.map(({ finger, from, to, fret }) => (
        <line key={finger} x1={x(from)} x2={x(to)} y1={y(fret)} y2={y(fret)} className="stroke-chord" strokeWidth="13" strokeLinecap="round" />
      ))}
      {frets.map((fret, string) =>
        fret ? (
          <g key={string}>
            <circle cx={x(string)} cy={y(fret)} r="7" className="fill-chord" />
            <text x={x(string)} y={y(fret) + 3.5} textAnchor="middle" className="fill-stage text-[10px] font-bold">{fingers[string]}</text>
          </g>
        ) : (
          <text key={string} x={x(string)} y={TOP - 8} textAnchor="middle" className="fill-dim text-[12px]">{fret === 0 ? "○" : "×"}</text>
        ),
      )}
    </svg>
  );
}
