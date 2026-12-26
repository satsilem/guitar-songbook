import type { PrintOptions } from "@/lib/print";
import { PrintSong, type Sheet } from "./PrintSong";
import { PrintToolbar } from "./PrintToolbar";

type PrintSheetProps = {
  sheets: Sheet[];
  /** Of the list, on its own page. */
  name?: string;
  note?: string;
  options: PrintOptions;
  path: string;
  back: string;
};

/** The page that is printed. */
export function PrintSheet({ sheets, name, note, options, path, back }: PrintSheetProps) {
  return (
    <>
      <PrintToolbar options={options} path={path} back={back} />
      <main className="paper">
        {options.notes && note && <p className="mb-4 whitespace-pre-wrap" data-testid="list-note">{note}</p>}
        {sheets.length === 0 && <><h1 className="text-[1.6em] font-bold">{name}</h1><p>No songs in this list.</p></>}
        {sheets.map((sheet) => <PrintSong key={sheet.song.id} sheet={sheet} options={options} />)}
      </main>
    </>
  );
}
