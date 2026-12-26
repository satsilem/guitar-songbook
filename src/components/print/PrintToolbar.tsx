import Link from "next/link";
import { printQuery, type PrintOptions } from "@/lib/print";
import { PrintButton } from "./PrintButton";

/** `path` is the sheet's own address, `back` the page it was opened from. */
export function PrintToolbar({ options, path, back }: { options: PrintOptions; path: string; back: string }) {
  const { diagrams, notes, columns } = options;
  const switches: [string, PrintOptions][] = [
    [`Diagrams: ${diagrams ? "on" : "off"}`, { ...options, diagrams: !diagrams }],
    [`Notes: ${notes ? "on" : "off"}`, { ...options, notes: !notes }],
    [`Columns: ${columns}`, { ...options, columns: columns === 2 ? 1 : 2 }],
  ];
  return (
    <nav className="flex flex-wrap gap-2 p-4 print:hidden" aria-label="Print">
      <Link href={back} className="button font-normal">Back</Link>
      {switches.map(([name, next]) => (
        <Link key={name} href={path + printQuery(next)} replace prefetch={false} scroll={false} className="button font-normal">{name}</Link>
      ))}
      <PrintButton />
    </nav>
  );
}
