import { isChord, transposeChord } from "@/lib/chords";
import { shownChord } from "@/lib/simplify";
import { isNoChord, parseBody, toWords } from "@/lib/chordpro";

type SongTextProps = { body: string; songKey: string; shift?: number; simplify?: boolean };

/** The song on screen, with every chord moved by `shift` semitones and made easier on request. */
export function SongText({ body, songKey, shift = 0, simplify = false }: SongTextProps) {
  const moved = (chord: string) => transposeChord(chord, shift, songKey);
  const shown = (chord: string) => shownChord(chord, songKey, shift, simplify);
  return parseBody(body).map((section, s) => (
    <section key={s} className="mb-[1.4em]">
      {section.label && <h2 className="mb-1 text-[0.8em] font-semibold text-dim">{section.label}</h2>}
      {section.lines.map((line, l) => {
        const words = toWords(line);
        const hasChords = line.some(({ chord }) => chord);
        const hasLyrics = line.some(({ text }) => text.trim());
        return (
          <p key={l} className="song-line">
            {words.map((word, w) => (
              <span key={w} className="song-word">
                {word.map(({ chord, text }, p) => {
                  // Two chords in a row need a gap; a chord before plain words does not.
                  const next = word[p + 1] ?? words[w + 1]?.[0];
                  return (
                    <span key={p} className="song-part">
                      {chord && (
                        <span
                          className={`song-chord ${next?.chord ? "pe-[0.35em]" : ""}`}
                          data-unknown={isChord(chord) ? undefined : ""}
                          data-silent={isNoChord(chord) ? "" : undefined}
                          data-easier={simplify && shown(chord) !== moved(chord) ? "" : undefined}
                        >
                          {shown(chord)}
                        </span>
                      )}
                      {hasChords && !chord && <span className="song-no-chord" />}
                      {hasLyrics && <span className="song-text">{text}</span>}
                    </span>
                  );
                })}
              </span>
            ))}
          </p>
        );
      })}
    </section>
  ));
}
