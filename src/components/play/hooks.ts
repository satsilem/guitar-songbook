import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { savePlayAction } from "@/app/songs/actions";
import type { PlayPatch, PlaySettings, PlayTarget } from "@/lib/song-rules";

/** A setting that belongs to the device, not the song, so it lives in the browser's storage. */
export function useStored(key: string, fallback: string): [string, (value: string) => void] {
  const event = `${key}-changed`;
  const value = useSyncExternalStore(
    useCallback(
      (changed) => {
        window.addEventListener(event, changed);
        return () => window.removeEventListener(event, changed);
      },
      [event],
    ),
    () => localStorage.getItem(key) ?? fallback,
    () => fallback,
  );
  return [
    value,
    (next) => {
      localStorage.setItem(key, next);
      window.dispatchEvent(new Event(event));
    },
  ];
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (changed) => {
        const media = matchMedia(query);
        media.addEventListener("change", changed);
        return () => media.removeEventListener("change", changed);
      },
      [query],
    ),
    () => matchMedia(query).matches,
    () => false,
  );
}

/** How the target is played, starting from `first`. The only place that saves it, never the song itself. */
export function usePlay(target: PlayTarget, first: PlaySettings) {
  const [to] = useState(target); // another target is another play screen, with its own key
  // Until something is changed here, a fresher answer of the server shows: a song come back to in a
  // hurry may have been read before its last change was saved.
  const [changed, setChanged] = useState<PlaySettings | null>(null);
  const play = changed ?? {
    play_transpose: first.play_transpose,
    play_capo: first.play_capo,
    play_simplify: first.play_simplify,
    play_tempo: first.play_tempo,
  };
  const [saved, setSaved] = useState(true);
  const unsaved = useRef<PlayPatch>({}); // goes along with the next change until a save succeeds

  function set(patch: PlayPatch) {
    // From what is there now: a tapped tempo comes a moment later, and the key may have moved since.
    setChanged((now) => ({ ...(now ?? play), ...patch }));
    const sent = { ...unsaved.current, ...patch };
    unsaved.current = sent;
    savePlayAction(to, sent).then(
      () => {
        if (unsaved.current === sent) unsaved.current = {};
        setSaved(true);
      },
      () => setSaved(false),
    );
  }

  // Leaving for the next song is the last chance for a change that could not be saved.
  useEffect(
    () => () => {
      if (Object.keys(unsaved.current).length > 0) savePlayAction(to, unsaved.current).catch(() => {});
    },
    [to],
  );
  return { play, set, saved };
}

/** Opening a song or a progression counts as use: this renews the 30-day session and its cookie. */
export function useSessionRenewal() {
  useEffect(() => {
    // Read to its end, or the browser keeps the request open.
    fetch("/api/auth/get-session").then((answer) => answer.text()).catch(() => {});
  }, []);
}

/** Keeps the screen on while the song is open. False when the browser cannot or will not. */
export function useWakeLock(): boolean {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let closed = false;
    async function request() {
      if (document.visibilityState !== "visible") return;
      try {
        // Missing on plain http, where reading .request throws and lands in the catch.
        const granted = await navigator.wakeLock.request("screen");
        if (closed) void granted.release();
        else {
          lock = granted;
          setAwake(true);
          // The system may take it back, for example on a low battery.
          granted.addEventListener("release", () => {
            if (!closed && document.visibilityState === "visible") setAwake(false);
          });
        }
      } catch {
        setAwake(false);
      }
    }
    void request();
    // The browser drops the lock when the tab is hidden, so ask again on return.
    document.addEventListener("visibilitychange", request);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
  return awake;
}
