// Made-up songs for tests that try many. The same seed gives the same songs.

/** Numbers from 0 to 1, the same for the same seed. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export const pick = <T>(random: () => number, items: readonly T[]): T => items[Math.floor(random() * items.length)];

const PIECES = [
  "καλη", "μέρα", "μέρα".normalize("NFD"), "ϊ", "ΐ".normalize("NFD"), "mor", "ning", "brr", "don't", "well-", "42", " ", " ", "  ", "👍🏽", "é".normalize("NFD"),
  "[Am]", "[G]", "[G]", "[Dx7]", "[N.C.]", "[", "]", "[]", "{", "}", "\t", ",",
  "\n", "\n", "\r\n", "\n\n", "\n{start_of_verse: One}\n", "\n{end_of_verse}\n", "\n{soc}\n", "\n{title: x}\n",
];

export const randomBody = (random: () => number): string => Array.from({ length: Math.floor(random() * 24) }, () => pick(random, PIECES)).join("");
