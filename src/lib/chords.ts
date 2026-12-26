// Chord maths. Pure functions, no imports: nothing here reads or writes a stored song.

// The name each key goes by, C upwards.
const MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const MINOR_KEYS = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];

// Root, suffix, optional slash bass: "F#m7b5", "Dsus4", "D/F#".
const CHORD =
  /^([A-G][#b]?)((?:maj|min|dim|aug|sus|add|alt|no|ma|mi|m|M|\+|-|°|ø|△|\d+\/\d+|[#b]?\d+|\([^()\s]*\))*)(?:\/([A-G][#b]?))?$/;

const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const wrap = (n: number) => ((n % 12) + 12) % 12;

function pitch(note: string): number {
  const accidental = note[1] === "#" ? 1 : note[1] === "b" ? -1 : 0;
  return wrap(NATURAL[note[0]] + accidental);
}

const LETTERS = "CDEFGAB";
const NOTES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

// How many letters above the starting note each distance is written: 4 semitones above A is
// a third, so it is some kind of C (C#), never a D (Db). In the order of 0 to 11 semitones.
const LETTER_STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];
// Diminished chords between two chords of a major key lead upwards: C, C#dim, Dm.
const LEADING_STEPS = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 6, 6];

/** Names the note `semitones` above `from`, on the letter its distance calls for. */
function noteAbove(from: string, semitones: number, letterSteps: number[]): string {
  const target = wrap(pitch(from) + semitones);
  const letter = LETTERS[(LETTERS.indexOf(from[0]) + letterSteps[wrap(semitones)]) % 7];
  const accidental = { 0: "", 1: "#", 11: "b" }[wrap(target - NATURAL[letter])];
  // Double sharps, Cb, Fb, E# and B# are correct on paper and slow to read, so they are not used.
  if (accidental === undefined || /Cb|Fb|E#|B#/.test(letter + accidental)) return NOTES[target];
  return letter + accidental;
}

export function isChord(text: string): boolean {
  return CHORD.test(text);
}

/** `transposeKey("C", 3)` is "Eb". A whole octave returns the key as typed. */
export function transposeKey(key: string, shift: number): string {
  if (wrap(shift) === 0) return key;
  const minor = key.endsWith("m");
  const root = minor ? key.slice(0, -1) : key;
  return (minor ? MINOR_KEYS : MAJOR_KEYS)[wrap(pitch(root) + shift)];
}

/** One name for a key, however it is written: "F#" and "Gb" are "Gb". */
export function sameKey(key: string): string {
  return key.endsWith("m") ? MINOR_KEYS[pitch(key.slice(0, -1))] : MAJOR_KEYS[pitch(key)];
}

/** The strings, thickest first. */
export const STANDARD_TUNING = "E A D G B E";
/** The same rule as the CHECK in db/schema.pgsql. */
export const TUNING_PATTERN = /^[A-G][#b]?(?: [A-G][#b]?){5}$/;
export const TUNINGS = [
  { name: "Half step down", tuning: "Eb Ab Db Gb Bb Eb" },
  { name: "Whole step down", tuning: "D G C F A D" },
  { name: "Drop D", tuning: "D A D G B E" },
];

/** Semitones from standard, 0 to 11, when every string moved by the same. Null when they did not: other shapes are needed. */
export function tuningShift(tuning: string): number | null {
  const standard = STANDARD_TUNING.split(" ");
  const shifts = tuning.split(" ").map((note, string) => wrap(pitch(note) - pitch(standard[string])));
  return shifts.every((shift) => shift === shifts[0]) ? shifts[0] : null;
}

/** Whether two tunings are the same, however their notes are written: D# or Eb. */
const sameTuning = (a: string, b: string) => a.split(" ").every((note, string) => pitch(note) === pitch(b.split(" ")[string]));
export const knownTuning = (tuning: string) => TUNINGS.find((known) => sameTuning(known.tuning, tuning)) ?? null;

/** "tuned D A D G B E (drop D)", or nothing for the standard one. */
function tuned(tuning: string): string[] {
  if (tuningShift(tuning) === 0) return [];
  const known = knownTuning(tuning);
  return [`tuned ${tuning}${known ? ` (${known.name.replace(/^./, (first) => first.toLowerCase())})` : ""}`];
}

/** The key a listener hears, some semitones up from the song as it is stored. */
export function soundingKey(song: { original_key: string; capo: number; tuning: string }, transpose: number): string {
  return transposeKey(song.original_key, song.capo + transpose + (tuningShift(song.tuning) ?? 0));
}

/**
 * Moves root and slash bass. The root is written by its place in the new key, the bass by its
 * place in the chord: E/G# in Am becomes A/C# in Dm.
 */
export function transposeChord(chord: string, shift: number, songKey: string): string {
  if (wrap(shift) === 0) return chord;
  const match = CHORD.exec(chord);
  if (!match) return chord;
  const [, root, suffix, bass] = match;

  const key = transposeKey(songKey, shift);
  const tonic = key.replace("m", "");
  const leads = !key.endsWith("m") && /^(?:dim|°|ø|m7b5)/.test(suffix);
  const newRoot = noteAbove(tonic, pitch(root) + shift - pitch(tonic), leads ? LEADING_STEPS : LETTER_STEPS);
  const newBass = bass && noteAbove(newRoot, pitch(bass) - pitch(root), LETTER_STEPS);
  return newRoot + suffix + (newBass ? `/${newBass}` : "");
}

// Semitones above the root for each kind of chord, under its shortest usual name.
const QUALITIES: Record<string, number[]> = {
  "": [0, 4, 7], m: [0, 3, 7], "5": [0, 7],
  "6": [0, 4, 7, 9], "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], add9: [0, 4, 7, 2], "6/9": [0, 4, 7, 9, 2],
  "9": [0, 4, 7, 10, 2], maj9: [0, 4, 7, 11, 2], "11": [0, 4, 7, 10, 2, 5], "13": [0, 4, 7, 10, 2, 5, 9],
  m6: [0, 3, 7, 9], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 2], m11: [0, 3, 7, 10, 2, 5], mmaj7: [0, 3, 7, 11], madd9: [0, 3, 7, 2],
  add11: [0, 4, 7, 5], maj13: [0, 4, 7, 11, 2, 5, 9], m13: [0, 3, 7, 10, 2, 5, 9],
  "maj7#11": [0, 4, 7, 11, 6], mmaj9: [0, 3, 7, 11, 2], "m6/9": [0, 3, 7, 9, 2], m9add6: [0, 3, 7, 10, 2, 9], madd11: [0, 3, 7, 5], "m7#5": [0, 3, 8, 10],
  sus2: [0, 2, 7], sus4: [0, 5, 7], "7sus4": [0, 5, 7, 10], "9sus4": [0, 5, 7, 10, 2],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], "7#5": [0, 4, 8, 10], "7b9": [0, 4, 7, 10, 1], "7#9": [0, 4, 7, 10, 3],
};
const OTHER_NAMES: Record<string, string> = {
  maj: "", M: "", "7M": "maj7", sus: "sus4", "7sus": "7sus4", "2": "add9", add2: "add9", "69": "6/9", "6add9": "6/9", m69: "m6/9", m6add9: "m6/9", "°": "dim", "°7": "dim7", ø: "m7b5", ø7: "m7b5",
  "+": "aug", "+7": "7#5", "7+": "7#5", "7+5": "7#5", aug7: "7#5", "△": "maj7",
};

export type ChordNotes = { root: number; quality: string; notes: number[]; bass: number | null };

/** What a chord is made of, as semitones above its root. Null for a kind the table does not hold. */
export function chordNotes(chord: string): ChordNotes | null {
  const match = CHORD.exec(chord);
  if (!match) return null;
  const [, root, suffix, bass] = match;
  // One spelling for each kind: "min7", "mi7" and "-7" are m7; "M7", "ma7" and "△7" are maj7.
  const plain = suffix
    .replace(/[()]/g, "")
    .replace(/△(?=\d)|M(?=\d)|ma(?![jd])/g, "maj")
    .replace(/min|mi|^-/, "m");
  const quality = OTHER_NAMES[plain] ?? plain;
  if (!Object.hasOwn(QUALITIES, quality)) return null;
  return { root: pitch(root), quality, notes: QUALITIES[quality], bass: bass ? pitch(bass) : null };
}

export type PlayState = {
  original_key: string;
  capo: number;
  tuning: string;
  play_transpose: number;
  play_capo: number;
};

/** Semitones from the stored shapes to the shapes on screen. */
export function shapeShift(song: Omit<PlayState, "original_key" | "tuning">): number {
  return song.play_transpose + song.capo - song.play_capo;
}

export function playLabel(song: PlayState): string {
  const shapes = transposeKey(song.original_key, shapeShift(song));
  const capo = song.play_capo === 0 ? "no capo" : `capo ${song.play_capo}`;
  return [`Sounds in ${soundingKey(song, song.play_transpose)}`, ...tuned(song.tuning), capo, `${shapes} shapes`].join(", ");
}

/** The same for a sheet of paper, the tuning and the capo first: they are what the hands do before the first chord. */
export function printLabel(song: PlayState): string {
  const sounding = soundingKey(song, song.play_transpose);
  const shapes = `${transposeKey(song.original_key, shapeShift(song))} shapes · sounds in ${sounding}`;
  const capo = song.play_capo === 0 ? "No capo" : `Capo ${song.play_capo}`;
  const [strings] = tuned(song.tuning);
  if (strings) return `${strings.replace("t", "T")} · ${capo} · ${shapes}`;
  return song.play_capo === 0 ? `No capo · key of ${sounding}` : `${capo} · ${shapes}`;
}

/** A first guess for the key field of an imported song, for the person to confirm. */
export function suggestKey(firstChord: string): string | null {
  const match = CHORD.exec(firstChord);
  if (!match) return null;
  return match[1] + (/^m(?!a)/.test(match[2]) ? "m" : "");
}
