import { useState } from "react";
import { setStarAction } from "@/app/songs/actions";
import { orElse } from "@/lib/offline";

/** Stars the song, wherever it is played from. */
export function StarButton({ songId, starred }: { songId: string; starred: boolean }) {
  // Until it is tapped here, a fresher answer of the server shows, as in usePlay().
  const [tapped, setTapped] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const on = tapped ?? starred;

  async function toggle() {
    if (saving) return;
    setTapped(!on);
    setSaving(true);
    const done = await orElse(setStarAction(songId, !on).then(() => true), false);
    if (!done) setTapped(null);
    setFailed(!done);
    setSaving(false);
  }

  return (
    <>
      <button type="button" aria-pressed={on} className={`button mt-3 gap-1.5 font-normal ${on ? "border-chord text-chord" : ""}`} onClick={toggle}>
        <span aria-hidden="true">{on ? "★" : "☆"}</span>Star
      </button>
      <p role="alert" className="mt-2 text-alert empty:hidden">{failed && "No connection: the star is not saved."}</p>
    </>
  );
}
