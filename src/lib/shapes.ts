// Where the fingers go. Written by hand; tests/unit/shapes.test.ts works out the notes of
// every shape from the tuning and compares them with the chord.
import { chordNotes } from "./chords.ts";

/** Six strings, thickest first. A fret is null for a string that is not played, 0 for open. */
export type Shape = { frets: (number | null)[]; fingers: number[] };

const TUNING = [40, 45, 50, 55, 59, 64]; // E A D G B E, as MIDI notes

/** "x32010" and "032010": one character for each string. */
function shape(frets: string, fingers: string): Shape {
  return {
    frets: [...frets].map((fret) => (fret === "x" ? null : Number(fret))),
    fingers: [...fingers].map(Number),
  };
}

export const OPEN_SHAPES: Record<string, Shape> = {
  C: shape("x32010", "032010"),
  C6: shape("x32210", "042310"),
  C7: shape("x32310", "032410"),
  Cmaj7: shape("x32000", "032000"),
  Cadd9: shape("x32033", "021034"),
  "C/B": shape("x22010", "023010"),
  "C/E": shape("032010", "032010"),
  "C/G": shape("332010", "342010"),
  D: shape("xx0232", "000132"),
  Dm: shape("xx0231", "000231"),
  D6: shape("xx0202", "000102"),
  Dm6: shape("xx0201", "000201"),
  D7: shape("xx0212", "000213"),
  Dm7: shape("xx0211", "000211"),
  Dmaj7: shape("xx0222", "000123"),
  Dsus2: shape("xx0230", "000130"),
  Dsus4: shape("xx0233", "000134"),
  "D/A": shape("x00232", "000132"),
  "D/F#": shape("200232", "100243"),
  "Dm/F": shape("xx3231", "003241"),
  E: shape("022100", "023100"),
  Em: shape("022000", "023000"),
  E6: shape("022120", "023140"),
  E7: shape("020100", "020100"),
  Em7: shape("020000", "020000"),
  Emaj7: shape("021100", "031200"),
  E9: shape("020102", "020103"),
  Em9: shape("020002", "020003"),
  Eadd9: shape("022102", "023104"),
  Esus4: shape("022200", "023400"),
  E7sus4: shape("020200", "020300"),
  "E7#9": shape("020103", "020104"),
  "E/B": shape("x22100", "023100"),
  "E/G#": shape("4x2100", "402100"),
  Fmaj7: shape("xx3210", "003210"),
  "F/A": shape("x03211", "003211"),
  "F/C": shape("x33211", "034211"),
  G: shape("320003", "210003"),
  G6: shape("320000", "210000"),
  G7: shape("320001", "320001"),
  Gmaj7: shape("320002", "320001"),
  G9: shape("3x0201", "300201"),
  Gadd9: shape("320203", "310204"),
  Gsus4: shape("3x0013", "300014"),
  "G/B": shape("x20003", "010003"),
  "G/F#": shape("2x0003", "200003"),
  A: shape("x02220", "001230"),
  Am: shape("x02210", "002310"),
  A6: shape("x02222", "001111"),
  Am6: shape("x02212", "002314"),
  A7: shape("x02020", "002030"),
  Am7: shape("x02010", "002010"),
  Amaj7: shape("x02120", "002130"),
  A9: shape("x02423", "001423"),
  Aadd9: shape("x02420", "001420"),
  Asus2: shape("x02200", "001200"),
  Asus4: shape("x02230", "001240"),
  A7sus4: shape("x02030", "001030"),
  "A/C#": shape("x42220", "041110"),
  "Am/C": shape("x32210", "042310"),
  "Am/G": shape("3x2210", "402310"),
  B7: shape("x21202", "021304"),
  Bm7: shape("x20202", "010203"),
  // Made for the chords of the songbook, and kinds that no form below gives as easily.
  F6: shape("xx3231", "003241"),
  Fadd9: shape("xx3213", "003214"),
  Em6: shape("022020", "012030"),
  Gsus2: shape("300233", "200134"),
  D7sus4: shape("xx0213", "000213"),
  E5: shape("022xxx", "012000"),
  A5: shape("x022xx", "001200"),
  D5: shape("xx023x", "000130"),
  B9: shape("x21222", "021333"),
  C9: shape("x32333", "021333"),
  "C#9": shape("x43444", "021333"),
  D9: shape("x54555", "021333"),
  Am9: shape("x02413", "002413"),
  Bm9: shape("x20222", "010234"),
  Cm9: shape("x31333", "021333"),
  "C#m9": shape("x42444", "021333"),
  Dm9: shape("x53555", "021333"),
  Cmaj9: shape("x30000", "030000"),
  Gmaj9: shape("3x0202", "300102"),
  Ddim: shape("xx0131", "000142"),
  Ddim7: shape("xx0101", "000102"),
  Dm7b5: shape("xx0111", "000111"),
  Am7b5: shape("x01013", "001024"),
  "C#m7b5": shape("x42000", "031000"),
  "F#m7b5": shape("2x2210", "203410"),
  Caug: shape("x32110", "032110"),
  Daug: shape("xx0332", "000231"),
  Eaug: shape("032110", "032110"),
  Faug: shape("xx3221", "004231"),
  Gaug: shape("321003", "321004"),
  Aaug: shape("x03221", "004231"),
  Bbaug: shape("x10332", "010342"),
  Baug: shape("x21003", "021003"),
  A7b9: shape("x02323", "001324"),
  B7b9: shape("x21212", "021314"),
  C7b9: shape("x32323", "021314"),
  D7b9: shape("x54545", "021314"),
  E7b9: shape("020101", "030102"),
  "B7#9": shape("x2123x", "021340"),
  "C7#9": shape("x3234x", "021340"),
  "C6/9": shape("x32233", "021134"),
  "Em6/9": shape("022022", "012034"),
  Emmaj9: shape("021002", "021003"),
  "F#11": shape("244300", "134200"),
  "Fmaj7#11": shape("133200", "134200"),
  "A/D": shape("xx0220", "000120"),
  "A/E": shape("002220", "001230"),
  "A/G": shape("3x2220", "401230"),
  "Am/B": shape("x22210", "023410"),
  "Am/E": shape("002210", "002310"),
  "Am7/G": shape("302010", "302010"),
  "A7sus4/G": shape("3x0230", "200130"),
  "Amaj7/B": shape("x22224", "011114"),
  "Asus4/F": shape("1x0230", "100230"),
  "B/F#": shape("224442", "112341"),
  "Bm/A": shape("x04432", "003421"),
  "Bm/E": shape("0x4432", "003421"),
  "Bm/F#": shape("224432", "113421"),
  "Bm/G": shape("3x0432", "200431"),
  "Bm/G#": shape("4x0432", "300421"),
  "Bm7/A": shape("x04432", "003421"),
  "B7/F#": shape("2x1202", "201304"),
  "Bsus4/F#": shape("2x4400", "103400"),
  "Bmadd11/A": shape("x04430", "002310"),
  "C/D": shape("xx0010", "000010"),
  "C#/F": shape("143121", "143121"),
  "C#m/G#": shape("446654", "113421"),
  "D/B": shape("x20232", "010243"),
  "D/C#": shape("x40232", "040132"),
  "D/E": shape("0x0232", "000132"),
  "D7/F#": shape("200212", "200314"),
  "Dsus2/F": shape("100230", "100230"),
  "Dsus2/F#": shape("200230", "100230"),
  "Dsus4/F#": shape("200233", "100234"),
  "Eb/Bb": shape("x11343", "011243"),
  "Ebm/C": shape("x3434x", "013240"),
  "Ebm/C#": shape("x4434x", "023140"),
  "Em/C#": shape("x42000", "031000"),
  "Em/D": shape("xx0000", "000000"),
  "Em/G": shape("322000", "312000"),
  "Em7/D": shape("xx0000", "000000"),
  "E7/B": shape("x20100", "020100"),
  "E7/G#": shape("4x2130", "402130"),
  "F#m/B": shape("x24222", "013111"),
  "G/D": shape("xx0003", "000003"),
  "Gadd9/E": shape("020203", "010203"),
  "Gadd11/A": shape("x00503", "000301"),
  "Gm/Bb": shape("x10033", "010034"),
  "Gmaj7/B": shape("x20002", "010002"),
};

type Form = "E" | "A" | "D"; // the string that holds the root

/** The shapes behind a barre, as they are at fret 1. They move to any root. */
export const BARRE_FORMS: Record<string, Partial<Record<Form, Shape>>> = {
  "": { E: shape("133211", "134211"), A: shape("x13331", "012341") },
  m: { E: shape("133111", "134111"), A: shape("x13321", "013421") },
  "7": { E: shape("131211", "131211"), A: shape("x13131", "013141") },
  m7: { E: shape("131111", "131111"), A: shape("x13121", "013121") },
  maj7: { E: shape("132211", "142311"), A: shape("x13231", "013241") },
  sus4: { E: shape("133311", "123411"), A: shape("x13341", "012341") },
  "5": { E: shape("133xxx", "134000"), A: shape("x133xx", "013400") },
  "6": { E: shape("13x231", "130241"), A: shape("x13333", "013333") },
  "9": { E: shape("131213", "131214") },
  add9: { E: shape("13x213", "130214") },
  "6/9": { E: shape("1x3233", "103244") },
  maj9: { E: shape("132213", "132214") },
  "11": { E: shape("111211", "111211"), A: shape("x11131", "011131") },
  "13": { E: shape("131231", "131241"), A: shape("x13133", "013144") },
  maj13: { E: shape("1x2231", "102341"), A: shape("x13233", "013244") },
  m6: { E: shape("133131", "123141"), A: shape("x13x23", "013024") },
  m9: { E: shape("131113", "131114") },
  m11: { E: shape("111111", "111111"), A: shape("x11121", "011121") },
  m13: { E: shape("131131", "131141"), A: shape("x13123", "013124") },
  mmaj7: { E: shape("132111", "132111"), A: shape("x13221", "014231") },
  mmaj9: { E: shape("132113", "132114") },
  madd9: { E: shape("133113", "123114") },
  "m6/9": { E: shape("133133", "123144") },
  m9add6: { E: shape("1x1133", "101134") },
  add11: { E: shape("113211", "113211"), A: shape("x11331", "011341") },
  madd11: { E: shape("113111", "113111"), A: shape("x11321", "011321") },
  "maj7#11": { E: shape("1222xx", "123400") },
  sus2: { E: shape("133x13", "123014"), A: shape("x13311", "013411") },
  "7sus4": { E: shape("131311", "131411"), A: shape("x13141", "013141") },
  "9sus4": { E: shape("131313", "121314"), A: shape("x11111", "011111") },
  dim: { E: shape("1231xx", "123100"), A: shape("x1232x", "012430") },
  dim7: { E: shape("123131", "123141"), A: shape("x12x23", "012034"), D: shape("xx1212", "001324") },
  m7b5: { E: shape("1211xx", "121100"), A: shape("x1212x", "013240"), D: shape("xx1222", "001222") },
  aug: { E: shape("1x3221", "104231"), A: shape("x1433x", "014230") },
  "7#5": { E: shape("1x1221", "101231"), A: shape("x1x132", "010132") },
  "m7#5": { E: shape("1x1121", "101121"), A: shape("x1412x", "014120") },
  "7b9": { E: shape("131212", "141213") },
  "7#9": { E: shape("131214", "131214") },
};
const FORM_ROOT = { E: 4, A: 9, D: 2 };

const barreFret = (form: Form, root: number) => ((root - FORM_ROOT[form] + 11) % 12) + 1; // 1 to 12

export function barre(form: Form, { frets, fingers }: Shape, root: number): Shape {
  const up = barreFret(form, root) - 1;
  return { frets: frets.map((fret) => fret && fret + up), fingers };
}

/** The notes a shape sounds, thickest string first. */
export function soundedNotes({ frets }: Shape): number[] {
  return frets.flatMap((fret, string) => (fret === null ? [] : [TUNING[string] + fret]));
}

const key = (name: string) => {
  const chord = chordNotes(name);
  return chord && [chord.root, chord.quality, chord.bass].join();
};
const OPEN = new Map(Object.entries(OPEN_SHAPES).map(([name, open]) => [key(name), open]));

export type Found = {
  shape: Shape;
  barre: boolean;
  /** The bass note of a slash chord whose own shape is not stored. */
  bass: string | null;
};

export function shapeFor(name: string): Found | null {
  const chord = chordNotes(name);
  if (!chord) return null;
  const open = OPEN.get(key(name));
  if (open) return { shape: open, barre: false, bass: null };
  if (chord.bass !== null) {
    const [, above, bass] = /^(.*)\/(.*)$/.exec(name)!;
    const found = shapeFor(above);
    return found && { ...found, bass };
  }
  const forms = BARRE_FORMS[chord.quality];
  if (!forms) return null;
  // The form nearest to the top of the neck.
  const [[form, moved]] = (Object.entries(forms) as [Form, Shape][]).sort(([a], [b]) => barreFret(a, chord.root) - barreFret(b, chord.root));
  return { shape: barre(form, moved, chord.root), barre: true, bass: null };
}

/** 0 open, 1 open but four fingers or one finger over two strings, 3 barre or no open string and past fret 3, 4 no shape. */
export function shapeCost(name: string): number {
  const found = shapeFor(name);
  if (!found) return 4;
  const { frets } = found.shape;
  if (found.barre || (!frets.includes(0) && Math.max(...frets.map(Number)) > 3)) return 3;
  const used = found.shape.fingers.filter(Boolean);
  return used.length > 3 || new Set(used).size < used.length ? 1 : 0;
}
