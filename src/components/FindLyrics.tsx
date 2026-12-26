"use client";

import { useRef, useState } from "react";
import { findLyricsAction } from "@/app/songs/actions";
import { addLyrics, type Version } from "@/lib/lyrics";
import { orElse } from "@/lib/offline";
import { chordsUrl } from "@/lib/song-rules";

const time = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const about = ({ album, seconds, lines, found }: Version) =>
  [album, seconds > 0 && time(seconds), lines === 1 ? "1 line" : `${lines} lines`, found === 1 ? "found once" : `found ${found} times`]
    .filter(Boolean)
    .join(", ");

/** What a search brought, for the title and artist it was for: with others in the form it is not shown. */
type Answer = { song: string; message: string; versions: Version[] };

type FindLyricsProps = {
  title: string;
  artist: string;
  /** The song text in the form. A pick changes this and nothing else. */
  body: string;
  onBody: (body: string) => void;
};

/** Looks for the song's lyrics on LRCLIB and puts the chosen ones in the form, and links to a web search for its chords. */
export function FindLyrics({ title, artist, body, onBody }: FindLyricsProps) {
  const [waiting, setWaiting] = useState(false);
  const [answer, setAnswer] = useState<Answer>({ song: "", message: "", versions: [] });
  const [picked, setPicked] = useState<{ before: string; after: string } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const song = `${title}\n${artist}`;
  const { message, versions } = answer.song === song ? answer : { message: "", versions: [] };
  const say = (message: string, versions: Version[] = []) => setAnswer({ song, message, versions });

  async function find() {
    if (waiting) return;
    setWaiting(true);
    say("");
    const found = await orElse(findLyricsAction(title, artist), { error: "No connection. Check it and try again." });
    setWaiting(false);
    if ("error" in found) return say(found.error);
    const count = found.versions.length;
    say(count === 1 ? "1 version found. Tap it to use it." : `${count} versions found. Tap one to use it.`, found.versions);
  }

  function change(next: string, undo: typeof picked, said: string) {
    onBody(next);
    setPicked(undo);
    say(said);
    button.current?.focus({ preventScroll: true }); // the button that was pressed is gone
  }

  function pick({ text }: Version) {
    const after = addLyrics(body, text);
    change(after, { before: body, after }, "The lyrics are in the song text, not saved yet. Check the words, set Copyright and take off the to-check tag.");
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {/* Not `disabled` while it waits: that would drop the focus. */}
        <button ref={button} type="button" className="button" aria-disabled={waiting} onClick={find}>
          {waiting ? "Looking" : "Find lyrics"}
        </button>
        <a href={chordsUrl(title, artist)} target="_blank" rel="noopener noreferrer" className="button">Find chords</a>
        {picked?.after === body && (
          <button type="button" className="button font-normal" onClick={() => change(picked.before, null, "The earlier text is back.")}>Undo</button>
        )}
      </div>
      <p role="status" className="mt-2 text-sm">{message}</p>
      {versions.length > 0 && (
        <ul aria-label="Lyrics found" className="mt-2 space-y-2">
          {versions.map((version, i) => (
            <li key={i}>
              <button type="button" className="button w-full flex-col items-start py-2 text-left" onClick={() => pick(version)}>
                <span>{version.artist || "No artist given"} </span>
                <span className="text-sm font-normal text-dim">{about(version)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
