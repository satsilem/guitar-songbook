// Putting chords into a song by tapping its words. Pure: src/components/PlaceChords.tsx is the screen.
// Every place is an index into the song text as it is held, so what is not touched stays as it is.
import { cleanChord, isNoChord, mapBody, mapLine, parseBody, type MappedLine, type Section } from "./chordpro.ts";
import { isChord } from "./chords.ts";

const graphemes = new Intl.Segmenter();
const isVowel = (sign: string) => /^[aeiouyαεηιουω]/.test(sign.normalize("NFD").toLowerCase());

/** Where the pieces of a word start: before the letters that lead into each vowel, "κα·λη·μέ·ρα". */
export function cuts(word: string): number[] {
  if (!word) return [];
  const found = [0];
  let vowels = 0;
  let lead = 0; // where the letters just before this one start
  let last: "vowel" | "letter" | "other" = "other";
  for (const { segment, index } of graphemes.segment(word)) {
    const kind = isVowel(segment) ? "vowel" : /^\p{L}/u.test(segment) ? "letter" : "other";
    if (kind === "vowel" && last !== "vowel" && vowels++ > 0) found.push(last === "letter" ? lead : index);
    if (kind === "letter" && last !== "letter") lead = index;
    last = kind;
  }
  return found;
}

/** What can be tapped in a line. A chord goes in at `at`; a chord itself is at its "[". */
export type Target = { kind: "chord" | "piece" | "end"; at: number; text: string };

export function targetsOf(line: string): Target[] {
  if (!line.trim()) return [];
  const targets = mapLine(line).flatMap(({ chord, text, at, textAt }): Target[] => [
    ...(chord === null ? [] : [{ kind: "chord" as const, at, text: chord }]),
    // Not from an accent that sits on the space or bracket before it.
    ...[...text.matchAll(/[^\s\p{M}]\S*/gu)].flatMap(({ 0: word, index }) =>
      cuts(word).map((cut, i, all) => ({ kind: "piece" as const, at: textAt + index + cut, text: word.slice(cut, all[i + 1]) })),
    ),
  ]);
  return [...targets, { kind: "end", at: line.length, text: "" }];
}

/** Bars and repeats, "| (x2)", are no words. */
const hasWords = (text: string) => /[\p{L}\p{N}]/u.test(text.replace(/(?<![\p{L}\p{N}])(?:x\d+|\d+x)(?![\p{L}\p{N}])/giu, ""));

/** The parts of a song that hold chords and no words. */
export function chartOf(body: string): Section[] {
  return parseBody(body).filter(({ lines }) => {
    const parts = lines.flat();
    return parts.some(({ chord }) => chord !== null) && !parts.some(({ text }) => hasWords(text));
  });
}

/** Everything that can be tapped in a song, line by line. */
const targetLines = (body: string): Target[][] =>
  mapBody(body)
    .flatMap(({ lines }) => lines)
    .map(({ start, end }) => targetsOf(body.slice(start, end)).map((target) => ({ ...target, at: start + target.at })))
    .filter((targets) => targets.length > 0);

export const placesIn = (body: string): Target[] => targetLines(body).flat();

/** What a step did: at `at` it took out `cut` and put in `put`. `selected` is the chord that was chosen before it. */
type Step = { at: number; cut: string; put: string; selected: number | null };

/** The placing screen. `selected` and `cursor` are places: the chosen chord, and what the arrow keys are on. */
export type Place = {
  body: string;
  /** The chords to choose from. Their order never changes, so no button moves under the finger. */
  bar: string[];
  armed: string | null;
  selected: number | null;
  cursor: number | null;
  /** What just happened, for the person. */
  said: string;
  steps: Step[];
};

const linesOf = (body: string) => mapBody(body).flatMap(({ lines }) => lines);
const chordsIn = (lines: MappedLine[]) =>
  lines.flatMap(({ fragments }) => fragments.flatMap(({ chord, at }) => (chord === null ? [] : [{ chord, at }])));
const wordsIn = (lines: MappedLine[]) => lines.flatMap(({ fragments }) => fragments.map(({ text }) => text)).join("").replace(/\s/g, "");
const lineAt = (body: string, at: number) => linesOf(body).find(({ start, end }) => at >= start && at <= end);
const isChordsOnly = ({ fragments }: MappedLine) => fragments.some(({ chord }) => chord !== null) && !fragments.some(({ text }) => hasWords(text));

export function openPlace(body: string): Place {
  const bar = [...new Set(chordsIn(linesOf(body)).map(({ chord }) => chord))];
  return { body, bar, armed: null, selected: null, cursor: null, said: "", steps: [] };
}

export const arm = (place: Place, chord: string): Place => ({ ...place, armed: chord, said: `${chord} is chosen. Tap where it goes.` });

/** A chord that is not in the bar yet, as typed. */
export function other(place: Place, typed: string): Place {
  const chord = cleanChord(typed.trim());
  if (!isChord(chord) && !isNoChord(chord)) return { ...place, said: chord ? `${chord} is not a chord the app knows.` : "Type a chord first." };
  return arm(place.bar.includes(chord) ? place : { ...place, bar: [...place.bar, chord] }, chord);
}

/** The target closest to a place: a step can join two pieces, or part one. */
function near(body: string, at: number): number | null {
  const far = (target: Target) => Math.abs(target.at - at);
  return placesIn(body).reduce<Target | null>((best, target) => (best && far(best) <= far(target) ? best : target), null)?.at ?? null;
}

/** One change to the text. Refused when it would change anything but the chords between `at` and `at + cut`. */
function splice(place: Place, { at, cut, put }: Omit<Step, "selected">, selected: number | null, said: string): Place {
  const body = place.body.slice(0, at) + put + place.body.slice(at + cut.length);
  if (put === cut) return { ...place, selected, cursor: selected, said }; // two chords of one name changed places
  const grown = put.length - cut.length;
  const was = linesOf(place.body);
  const now = linesOf(body);
  const wanted = [
    ...chordsIn(was).filter((one) => one.at < at),
    ...mapLine(put, at).flatMap(({ chord, at }) => (chord === null ? [] : [{ chord, at }])),
    ...chordsIn(was).filter((one) => one.at >= at + cut.length).map(({ chord, at }) => ({ chord, at: at + grown })),
  ];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const breaks = (text: string) => text.split("\r\n").length;
  if (!same(chordsIn(now), wanted) || wordsIn(now) !== wordsIn(was) || breaks(body) !== breaks(place.body)) {
    return { ...place, said: "That would change more than this chord. Do it in the song text." };
  }
  return { ...place, body, selected, cursor: selected ?? near(body, at), said, steps: [...place.steps, { at, cut, put, selected: place.selected }] };
}

/** A tap on a chord chooses it. A tap on a piece or a line's end puts the armed chord there. */
export function tap(place: Place, at: number): Place {
  const { body, armed } = place;
  const line = lineAt(body, at);
  const target = line && targetsOf(body.slice(line.start, line.end)).find((one) => line.start + one.at === at);
  if (!target) return place;
  if (target.kind === "chord") return { ...place, selected: at, cursor: at, said: `${target.text} is selected.` };
  if (armed === null) return { ...place, cursor: at, said: "Choose a chord first." };

  if (isChordsOnly(line)) {
    const gap = /\s$/.test(body.slice(line.start, at)) ? "" : " ";
    return splice(place, { at, cut: "", put: `${gap}[${armed}]` }, at + gap.length, `${armed} is placed.`);
  }
  const there = line.fragments.find(({ chord, textAt }) => chord === armed && textAt === at);
  if (there) return { ...place, selected: there.at, cursor: there.at, said: `${armed} is already there.` };
  return splice(place, { at, cut: "", put: `[${armed}]` }, at, `${armed} is placed.`);
}

/** The chosen chord, with what is beside it in its line. */
function chosen({ body, selected }: Place) {
  const fragments = (selected !== null && lineAt(body, selected)?.fragments) || [];
  const i = fragments.findIndex(({ chord, at }) => chord !== null && at === selected);
  return i < 0 ? null : { one: fragments[i], before: fragments.at(i - 1 < 0 ? fragments.length : i - 1), after: fragments.at(i + 1) };
}

/** Moves the chosen chord one letter, or past the chord it touches. */
export function move(place: Place, by: -1 | 1): Place {
  const found = chosen(place);
  if (!found) return place;
  const { one, before, after } = found;
  const name = `[${one.chord}]`;
  const said = `${one.chord} is moved.`;

  const passed = by > 0
    ? [...graphemes.segment(one.text)][0]?.segment ?? (after && `[${after.chord}]`)
    : [...graphemes.segment(before?.text ?? "")].at(-1)?.segment ?? (before && before.chord !== null ? `[${before.chord}]` : undefined);
  if (!passed) return { ...place, said: `${one.chord} is at the ${by > 0 ? "end" : "start"} of its line.` };
  if (by > 0) return splice(place, { at: one.at, cut: name + passed, put: passed + name }, one.at + passed.length, said);
  return splice(place, { at: one.at - passed.length, cut: passed + name, put: name + passed }, one.at - passed.length, said);
}

export function remove(place: Place): Place {
  const found = chosen(place);
  if (!found) return place;
  const { chord, at, text } = found.one;
  const name = `[${chord}]`;
  const said = `${chord} is removed.`;
  // On a line of chords one of the two spaces around it goes too.
  if (isChordsOnly(lineAt(place.body, at)!)) {
    const space = found.before?.text.match(/[ \t]$/)?.[0];
    if (space) return splice(place, { at: at - space.length, cut: space + name, put: "" }, null, said);
    if (/^[ \t]/.test(text)) return splice(place, { at, cut: name + text[0], put: "" }, null, said);
  }
  return splice(place, { at, cut: name, put: "" }, null, said);
}

/** Gives the chosen chord the name of the armed one. */
export function rename(place: Place): Place {
  const chord = chosen(place)?.one.chord;
  const { armed, selected } = place;
  if (!chord || selected === null || armed === null || chord === armed) return place;
  return splice(place, { at: selected, cut: `[${chord}]`, put: `[${armed}]` }, selected, `${chord} is now ${armed}.`);
}

export function undo(place: Place): Place {
  const step = place.steps.at(-1);
  if (!step) return place;
  const { at, cut, put, selected } = step;
  const body = place.body.slice(0, at) + cut + place.body.slice(at + put.length);
  return { ...place, body, selected, cursor: selected ?? near(body, at), said: "The last step is undone.", steps: place.steps.slice(0, -1) };
}

/** The arrow keys, Home and End, from target to target. Up and down keep the place in the line. */
export function walk(place: Place, key: string): Place {
  const lines = targetLines(place.body);
  const all = lines.flat();
  if (!all.length) return place;
  const go = (at: number): Place => ({ ...place, cursor: at });
  const i = all.findIndex(({ at }) => at === place.cursor);
  if (i < 0) return go(all[0].at);
  const row = lines.findIndex((line) => line.includes(all[i]));
  const line = lines[row];

  if (key === "Home") return go(line[0].at);
  if (key === "End") return go(line.at(-1)!.at);
  if (key === "ArrowLeft") return go(all[Math.max(i - 1, 0)].at);
  if (key === "ArrowRight") return go(all[Math.min(i + 1, all.length - 1)].at);
  const next = lines[row + (key === "ArrowUp" ? -1 : 1)];
  return next ? go(next[Math.min(line.indexOf(all[i]), next.length - 1)].at) : place;
}
