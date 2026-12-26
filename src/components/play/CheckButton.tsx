import Link from "next/link";
import { useState } from "react";
import { setCheckedAction } from "@/app/songs/actions";
import { orElse } from "@/lib/offline";
import type { ToCheck } from "@/lib/songs";

type CheckButtonProps = {
  songId: string;
  /** Whether the song has the to-check tag. */
  tagged: boolean;
  /** A list has its own way to the next song. */
  inList: boolean;
};

/** Takes the to-check tag off a song that was played through. */
export function CheckButton({ songId, tagged, inList }: CheckButtonProps) {
  // After a tap the song has no tag any more, so what to show, with Undo, is kept here.
  const [tapped, setTapped] = useState<{ checked: boolean; rest: ToCheck } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!tapped && !tagged) return null;
  const checked = tapped?.checked ?? false;
  const { next = null, left = 0 } = tapped?.rest ?? {};

  async function toggle() {
    if (saving) return;
    setSaving(true);
    const rest = await orElse(setCheckedAction(songId, !checked), null);
    if (rest) setTapped({ checked: !checked, rest });
    setFailed(!rest);
    setSaving(false);
  }

  return (
    <section aria-label="Check" className="mt-8 break-inside-avoid">
      <p role="status" className="mb-2">
        {!checked ? "This song is still to check." : left ? `Checked. ${left} left to check.` : "Checked. Every song is checked."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-disabled={saving} className={`button ${checked ? "font-normal" : "button-main"}`} onClick={toggle}>
          {checked ? "Undo" : "Sounds right"}
        </button>
        {checked && next && !inList && (
          // Replaces the history entry, so Back returns to where the checking started.
          <Link href={`/songs/${next.id}`} replace prefetch={false} className="button">Next to check: {next.title}</Link>
        )}
      </div>
      <p role="alert" className="mt-2 text-alert empty:hidden">{failed && "No connection: that is not saved. Try again."}</p>
    </section>
  );
}
