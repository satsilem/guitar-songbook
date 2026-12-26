"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { capoFor, keyOr, keysFor, litBar, numeralChords, numeralsOf, type Progression } from "@/lib/progressions";
import { TEMPO } from "@/lib/song-rules";
import { BeatDots } from "../play/BeatDots";
import { ChordBox, ChordBoxes } from "../play/ChordBoxes";
import { useSessionRenewal, useStored, useWakeLock } from "../play/hooks";
import { Row } from "../play/Row";
import { Stepper } from "../play/Stepper";
import { SwitchButton } from "../play/SwitchButton";
import { useBeat } from "../play/useBeat";

const BEATS = 4; // in every bar

/** A progression to play along with. Nothing of it is saved but the tempo and the sound, for this device. */
export function Practice({ progression }: { progression: Progression }) {
  const keys = keysFor(progression.minor);
  // The key is in the address and nowhere else, so a reload, a shared link and coming back keep it.
  const key = keyOr(progression, useSearchParams().get("key") ?? undefined);
  const [sevenths, setSevenths] = useState(progression.seventhsFirst);
  const [withCapo, setWithCapo] = useState(false);
  const [storedTempo, setTempo] = useStored("gsa-learn-tempo", "80");
  const bpm = Math.min(TEMPO.max, Math.max(TEMPO.min, Number(storedTempo) || 80));
  const [sound, setSound] = useStored("gsa-beat-sound", "off");
  const beat = useBeat(bpm, BEATS, sound === "on");
  useWakeLock();
  useSessionRenewal();

  const numerals = numeralsOf(progression, sevenths);
  const written = numeralChords(numerals, key);
  const capo = capoFor(written, key);
  const chords = capo && withCapo ? capo.chords : written;
  const lit = beat.running ? litBar(beat.bar, chords.length) : null;

  const changeKey = (next: string) => window.history.replaceState(null, "", `?key=${encodeURIComponent(next)}`);
  // From the address itself: a second quick tap can come before the first one is shown.
  function step(by: number) {
    const now = keyOr(progression, new URLSearchParams(window.location.search).get("key") ?? undefined);
    changeKey(keys[(keys.indexOf(now) + by + 12) % 12]);
  }
  function changeSound(on: boolean) {
    if (on) beat.allowSound();
    setSound(on ? "on" : "off");
  }

  return (
    <>
      <ol className="grid grid-cols-4 gap-2" aria-label="Bars">
        {chords.map((chord, bar) => (
          <li key={bar} data-lit={bar === lit ? "" : undefined} className={`rounded-lg border py-2 text-center ${bar === lit ? "border-chord bg-chord text-stage" : "border-line bg-panel"}`}>
            <span className={`block text-sm ${bar === lit ? "" : "text-dim"}`}>{numerals[bar]}</span>
            <span className={`block text-lg font-bold ${bar === lit ? "" : "text-chord"}`}>{chord}</span>
          </li>
        ))}
      </ol>
      {capo && withCapo && <p className="mt-2 text-dim">{capo.label}</p>}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Stepper name="Key" lessLabel="Key down" moreLabel="Key up" less={() => step(-1)} more={() => step(1)}>
          <span className="text-lg font-bold text-chord" aria-hidden="true">{key}</span>
          <select className="absolute inset-0 cursor-pointer opacity-0" aria-label="Key" value={key} onChange={(event) => changeKey(event.target.value)}>
            {keys.map((name) => <option key={name}>{name}</option>)}
          </select>
        </Stepper>
        <button type="button" className={`button ${beat.running ? "border-chord text-chord" : ""}`} aria-pressed={beat.running} onClick={beat.toggle}>Beat</button>
        <Stepper name="Tempo" lessLabel="Slower beat" moreLabel="Faster beat" atMin={bpm === TEMPO.min} atMax={bpm === TEMPO.max} less={() => setTempo(String(Math.max(TEMPO.min, bpm - 5)))} more={() => setTempo(String(Math.min(TEMPO.max, bpm + 5)))}>
          <span className="text-lg font-bold">{bpm}</span>
        </Stepper>
      </div>

      {beat.running && (
        <section aria-labelledby="playing" className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-3">
          <h2 id="playing" className="sr-only">Playing</h2>
          {lit === null ? <p className="self-center text-center text-lg">Count in</p> : <ChordBox name={chords[lit]} title="Now" picked />}
          <ChordBox name={chords[lit === null ? 0 : (lit + 1) % chords.length]} title="Next" />
        </section>
      )}

      <div className="mt-4 divide-y divide-line border-y border-line">
        {progression.sevenths && (
          <Row name="Sevenths" help="The same bars with a richer sound.">
            <SwitchButton name="Sevenths" on={sevenths} set={setSevenths} />
          </Row>
        )}
        {capo && (
          <Row name={`Easier shapes: capo ${capo.capo}, ${capo.shapes} shapes`} help="The same sound.">
            <SwitchButton name={`Easier shapes: capo ${capo.capo}, ${capo.shapes} shapes`} on={withCapo} set={setWithCapo} />
          </Row>
        )}
        <Row name={`The key of ${key}`} help="Its chords and its neighbours.">
          <Link href={`/circle?key=${encodeURIComponent(key)}`} className="button shrink-0 font-normal">Circle</Link>
        </Row>
        <Row name="Beat sound" help={sound === "on" ? "No sound? A phone on silent mutes it. The dots still show the beat." : undefined}>
          <SwitchButton name="Beat sound" on={sound === "on"} set={changeSound} />
        </Row>
      </div>

      <h2 className="mt-6 mb-3 text-xl font-bold">Chords</h2>
      <ChordBoxes chords={[...new Set(chords)]} />
      {beat.running && <BeatDots count={BEATS} lit={beat.beat} upright={false} />}
    </>
  );
}
