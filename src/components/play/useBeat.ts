import { useEffect, useRef, useState } from "react";
import { beatsSince, beatTime, nextBeat, rebase } from "@/lib/beat";

const AHEAD = 0.25; // seconds of clicks booked on the audio clock, so a slow frame is not heard
const AUDIO_WAIT = 0.5; // seconds the first beat may wait for the sound to be ready

const seconds = () => performance.now() / 1000;

function click(audio: AudioContext, at: number, first: boolean): OscillatorNode {
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.frequency.value = first ? 1500 : 1000;
  volume.gain.setValueAtTime(0.5, at);
  volume.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  tone.connect(volume).connect(audio.destination);
  tone.start(at);
  tone.stop(at + 0.05);
  return tone;
}

/** The metronome. `beat` is the beat of the bar going on and `bar` that bar, both from 0. */
export function useBeat(bpm: number, perBar: number, sound: boolean) {
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState(0);
  const [bar, setBar] = useState(0);
  const audio = useRef<AudioContext | null>(null);
  // `start` is null until the first beat falls; `next` is the next beat to click.
  const pace = useRef<{ start: number | null; bpm: number; next: number }>({ start: null, bpm, next: 0 });

  /** Browsers start audio only from inside a tap, so the taps on Beat and Beat sound call this. */
  function allowSound() {
    audio.current ??= new AudioContext();
    void audio.current.resume();
  }

  function toggle() {
    if (!running) {
      if (sound) allowSound();
      pace.current = { start: null, bpm, next: 0 };
      setBeat(0);
      setBar(0);
    }
    setRunning(!running);
  }

  useEffect(() => {
    if (!running) return;
    const at = pace.current;
    const asked = seconds();
    if (at.start !== null) at.start = rebase(at.start, asked, at.bpm, bpm);
    at.bpm = bpm;
    const out = sound ? audio.current : null;
    let booked: { tone: OscillatorNode; time: number; beat: number }[] = [];
    let frame = 0;
    const step = () => {
      frame = requestAnimationFrame(step);
      const now = seconds();
      const ready = out?.state === "running"; // while it is not, its clock stands still
      if (at.start === null && out && !ready && now - asked < AUDIO_WAIT) return;
      const start = (at.start ??= now);
      const beats = Math.floor(beatsSince(start, now, bpm));
      setBeat(beats % perBar);
      setBar(Math.floor(beats / perBar));
      if (!out || !ready) return;
      booked = booked.filter(({ time }) => time > out.currentTime);
      at.next = nextBeat(at.next, start, now, bpm);
      for (; beatTime(start, at.next, bpm) < now + AHEAD; at.next++) {
        const time = out.currentTime + Math.max(0, beatTime(start, at.next, bpm) - now);
        booked.push({ tone: click(out, time, at.next % perBar === 0), time, beat: at.next });
      }
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      // A click still to come belongs to the old tempo: take it back, and book its beat again.
      for (const { tone, time, beat } of booked) {
        if (time <= out!.currentTime) continue;
        tone.stop();
        at.next = Math.min(at.next, beat);
      }
    };
  }, [running, bpm, perBar, sound]);

  useEffect(() => () => void audio.current?.close(), []);

  return { beat, bar, running, toggle, allowSound };
}
