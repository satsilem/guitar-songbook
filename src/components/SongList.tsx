"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { choicesIn, narrow, type Filters, type SongRow } from "@/lib/find";

function addressOf({ q, tag, starred, style, key, easy }: Filters): string {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q);
  if (tag) params.set("tag", tag);
  if (starred) params.set("starred", "1");
  if (style) params.set("style", style);
  if (key) params.set("key", key);
  if (easy) params.set("easy", "1");
  return params.size ? `/songs?${params}` : "/songs";
}

/** Shows another view without asking the server: every song is here already. */
function go(address: string, how: "pushState" | "replaceState") {
  try {
    window.history[how](null, "", address);
  } catch {
    // Safari refuses too many changes in a short time. The list still follows what is typed.
  }
}

const Star = () => <span aria-hidden="true">★</span>;

/** The songs, with a search that shortens the list at every letter, and filters. All of it is in the address, so Back returns to it. */
export function SongList({ songs }: { songs: SongRow[] }) {
  const params = useSearchParams();
  const address = (name: string) => params.get(name) ?? "";
  // The field cannot follow the address, which comes a moment later: fast typing would lose letters.
  const [q, setQ] = useState(address("q"));
  const field = useRef<HTMLInputElement>(null);
  const late = useRef<{ timer: number; write: () => void } | null>(null);
  useEffect(() => {
    // Letters typed before the page was ready are in the field and nowhere else.
    setQ(field.current!.value);
    const back = () => {
      window.clearTimeout(late.current?.timer);
      late.current = null;
      if (window.location.pathname === "/songs") setQ(new URLSearchParams(window.location.search).get("q") ?? "");
    };
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      window.clearTimeout(late.current?.timer); // another page's address is not ours to change
    };
  }, []);

  /** Writes the typed letters to the address now, so Back finds them there. */
  function writeAddress() {
    window.clearTimeout(late.current?.timer);
    late.current?.write();
    late.current = null;
  }

  const filters: Filters = { q, tag: address("tag"), starred: address("starred") === "1", style: address("style"), key: address("key"), easy: address("easy") === "1" };
  const { tag, starred, easy } = filters;
  const found = narrow(songs, filters);
  const choices = choicesIn(songs);
  const filtered = addressOf(filters) !== "/songs";
  const onlyStarred = addressOf(filters) === "/songs?starred=1";

  function type({ value: text }: HTMLInputElement) {
    setQ(text);
    // With the first letter the search goes to the top, so the songs found stand above the phone's keyboard.
    if (!q && text) field.current?.scrollIntoView();
    // Once, after the last letter: browsers limit how often an address changes.
    window.clearTimeout(late.current?.timer);
    const write = () => go(addressOf({ ...filters, q: text }), "replaceState");
    late.current = { timer: window.setTimeout(writeAddress, 300), write };
  }

  function show(address: string) {
    writeAddress();
    go(address, "pushState");
  }

  /** Follows a link to another view of the list here. A tap that opens a new tab goes its own way. */
  function stay(event: MouseEvent, href: string): boolean {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    event.preventDefault();
    show(href);
    return true;
  }

  /** A filter that is on or off. A link, so it works before the page is ready, too. */
  const filter = (name: ReactNode, on: boolean, change: Partial<Filters>) => {
    const href = addressOf({ ...filters, ...change });
    return (
      <Link href={href} prefetch={false} aria-current={on ? "true" : undefined} className={`button gap-1.5 font-normal ${on ? "border-chord text-chord" : ""}`} onClick={(event) => stay(event, href)}>
        {name}
      </Link>
    );
  };
  const pick = (name: "style" | "key", label: string, any: string, options: { value: string; name: string }[]) => (
    <select name={name} aria-label={label} className={`field w-auto min-w-0 flex-1 sm:flex-none ${filters[name] ? "border-chord text-chord" : ""}`} value={filters[name]} onChange={(event) => show(addressOf({ ...filters, [name]: event.target.value }))}>
      <option value="">{any}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.name}</option>)}
    </select>
  );

  return (
    <>
      <search>
        <form
          action="/songs"
          className="mb-3 space-y-2"
          onSubmit={(event) => {
            event.preventDefault(); // the list is short already
            writeAddress();
            (document.activeElement as HTMLElement | null)?.blur(); // and the phone's keyboard makes room for it
          }}
        >
          {tag && <input type="hidden" name="tag" value={tag} />}
          {starred && <input type="hidden" name="starred" value="1" />}
          {easy && <input type="hidden" name="easy" value="1" />}
          <div className="flex gap-2">
            <input ref={field} className="field scroll-mt-3" type="search" name="q" value={q} onChange={(event) => type(event.target)} aria-label="Search songs" placeholder="Title, artist or style" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
            <button className="button">Search</button>
          </div>
          <div className="flex gap-2">
            {pick("style", "Style", "Any style", choices.styles)}
            {pick("key", "Key", "Any key", choices.keys)}
          </div>
        </form>
      </search>

      <nav aria-label="Filters and tags" className="mb-4 flex flex-wrap gap-2">
        {filter(<><Star />Starred</>, starred, { starred: !starred })}
        {filter("No barre", easy, { easy: !easy })}
        {/* While something is typed, only the tag in use keeps its place above the songs. */}
        {choices.tags.filter((name) => !q || name === tag).map((name) => <span key={name} className="contents">{filter(name, name === tag, { tag: name === tag ? "" : name })}</span>)}
      </nav>

      <div className="mb-3 flex min-h-12 items-center justify-between gap-4">
        <p role="status" className="text-dim">
          {filtered ? `${found.length} of ` : ""}{songs.length === 1 ? "1 song" : `${songs.length} songs`}
        </p>
        {filtered && (
          <Link
            href="/songs"
            prefetch={false}
            className="button font-normal"
            onClick={(event) => {
              if (stay(event, "/songs")) setQ("");
            }}
          >
            Show all songs
          </Link>
        )}
      </div>

      {found.length === 0 && (
        <p className="py-10 text-dim">
          {onlyStarred ? "No starred songs yet. Open a song and tap the star." : filtered ? "Nothing matches." : "No songs yet. Add the first one."}
        </p>
      )}
      <ul className="border-t border-line" onClickCapture={writeAddress}>
        {found.map((song) => (
          <li key={song.id} className="border-b border-line">
            <Link href={`/songs/${song.id}`} className="flex min-h-16 items-center justify-between gap-4 py-3">
              <span>
                <span className="block text-xl font-semibold">{song.title}</span>
                {song.artist && <span className="block text-dim">{song.artist}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-3">
                {song.starred && <span className="text-xl text-chord"><span className="sr-only">Starred </span><Star /></span>}
                {song.play_capo > 0 && <span className="capo">Capo {song.play_capo}</span>}
                <span className="text-xl font-bold text-chord">
                  <span className="sr-only">Key </span>
                  {song.key}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
