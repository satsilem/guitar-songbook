/** What a printed sheet shows. Kept in its address, never stored. */
export type PrintOptions = { diagrams: boolean; notes: boolean; columns: 1 | 2 };

/** Anything but the one value that switches from the default is the default. */
export function printOptions(raw: Record<string, string | string[] | undefined>): PrintOptions {
  return { diagrams: raw.diagrams !== "0", notes: raw.notes === "1", columns: raw.columns === "2" ? 2 : 1 };
}

export function printQuery({ diagrams, notes, columns }: PrintOptions): string {
  const query = new URLSearchParams();
  if (!diagrams) query.set("diagrams", "0");
  if (notes) query.set("notes", "1");
  if (columns === 2) query.set("columns", "2");
  return query.size ? `?${query}` : "";
}
