// The circle of fifths: which keys stand beside each other, and the chords they share.
import { transposeKey } from "./chords.ts";
import { keysFor, numeralChords } from "./progressions.ts";

/** The major keys clockwise from the top, each a fifth above the one before. */
export const RING = Array.from({ length: 12 }, (_, step) => keysFor(false)[(step * 7) % 12]);

/** The minor key with the same notes: Am for C. */
export const relativeMinor = (major: string) => transposeKey(`${major}m`, 9);

/** Where a key stands, from 0 at the top. A minor key stands under its major one. */
const placeOf = (key: string) => RING.findIndex((major) => major === key || relativeMinor(major) === key);

/** The key an address asks for, or C. */
export const circleKey = (raw: string | string[] | undefined) => [...RING, ...RING.map(relativeMinor)].find((key) => key === raw) ?? "C";

export function signature(key: string): string {
  const place = placeOf(key);
  const [count, sign] = place < 6 ? [place, "sharp"] : [12 - place, "flat"];
  return count === 0 ? "no sharps or flats" : `${count} ${sign}${count === 1 ? "" : "s"}`;
}

/** The keys whose home chords belong to a key: it, its two neighbours, and the other ring beside these. */
export function litWedges(key: string): string[] {
  const majors = [11, 0, 1].map((step) => RING[(placeOf(key) + step) % 12]);
  return [...majors, ...majors.map(relativeMinor)];
}

/** The same six as chords, counted from the home chord. */
export function sixChords(key: string): { numeral: string; chord: string }[] {
  const numerals = (key.endsWith("m") ? "i iv v bIII bVI bVII" : "I IV V vi ii iii").split(" ");
  return numeralChords(numerals, key).map((chord, i) => ({ numeral: numerals[i], chord }));
}

export const keyName = (key: string) => (key.endsWith("m") ? `${key.slice(0, -1)} minor` : `${key} major`);
