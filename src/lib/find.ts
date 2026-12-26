// Finding songs in the list while typing. Runs in the browser, so nothing here reads the database.

import { sameKey } from "./chords.ts";

/** A song as the Songs page lists it, without its text. */
export type SongRow = {
  id: string;
  title: string;
  artist: string | null;
  style: string | null;
  tags: string[];
  starred: boolean;
  /** The key that sounds, and the capo, as it is played now. */
  key: string;
  play_capo: number;
  /** Whether it can be played without a barre chord as it is played now. */
  easy: boolean;
};

/** Lower case without accents, and one kind of sigma, so "αγαπησ" finds "Αγάπης". */
export const foldText = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replaceAll("ς", "σ");

// A style is free text, so a kind is a word to look for in it: "Folk rock" is both.
const STYLES: Record<string, RegExp> = {
  ballad: /\bballad/, blues: /\bblues/, country: /\bcountry/, folk: /\bfolk/, pop: /\bpop\b/, rock: /\brock/, soul: /\bsoul/,
  waltz: /\bwaltz/, fingerpicked: /\bfingerpick|\barpeggio/,
};
/** The kinds a style text names. */
export const stylesOf = (style: string | null): string[] =>
  Object.keys(STYLES).filter((name) => STYLES[name].test(foldText(style ?? "")));

/** `key` is a name from sameKey(). */
export type Filters = { q: string; tag: string; starred: boolean; style: string; key: string; easy: boolean };

/** The songs that meet every filter. Found by title come first, then by artist, then by style. */
export function narrow(rows: SongRow[], filters: Partial<Filters>): SongRow[] {
  const { q = "", tag, starred, style, key, easy } = filters;
  const words = foldText(q).split(/\s+/).filter(Boolean);
  const kept = rows.filter((song) =>
    (!tag || song.tags.includes(tag)) &&
    (!starred || song.starred) &&
    (!style || stylesOf(song.style).includes(style)) &&
    (!key || sameKey(song.key) === key) &&
    (!easy || song.easy),
  );
  if (!words.length) return kept;
  const found: SongRow[][] = [[], [], []];
  for (const song of kept) {
    const texts = [song.title, song.artist ?? "", song.style ?? ""].map(foldText);
    const place = texts.findIndex((_, i) => {
      const text = texts.slice(0, i + 1).join(" ");
      return words.every((word) => text.includes(word));
    });
    if (place >= 0) found[place].push(song);
  }
  return found.flat();
}

/** What the filters can be set to: only what some song has. */
export function choicesIn(rows: SongRow[]) {
  const each = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
  const styles = new Set(rows.flatMap(({ style }) => stylesOf(style)));
  return {
    tags: each(rows.flatMap(({ tags }) => tags)),
    // A key that songs write in two ways is one choice with both names: F# / Gb.
    keys: each(rows.map(({ key }) => sameKey(key))).map((value) => ({
      value,
      name: each(rows.map(({ key }) => key).filter((key) => sameKey(key) === value)).join(" / "),
    })),
    styles: Object.keys(STYLES).filter((name) => styles.has(name)).map((name) => ({ value: name, name: name[0].toUpperCase() + name.slice(1) })),
  };
}
