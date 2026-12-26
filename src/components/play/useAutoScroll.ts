import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react";
import { pageSeconds, PIXELS_PER_SECOND } from "@/lib/paging";
import { pageOf, turnTo } from "./usePages";

/** Moves the song at `speed`: down the screen, or page by page when `pages` is a two-column box. */
export function useAutoScroll(speed: number, pages: RefObject<HTMLElement | null> | null, onEnd: () => void) {
  const end = useEffectEvent(onEnd);
  const read = useRef({ page: 0, part: 0 }); // how much of the page has been read, 0 to 1

  // A layout effect, so it has stopped before the next song of a list is put at its top.
  useLayoutEffect(() => {
    if (speed === 0) return;
    let frame = 0;
    let last = performance.now();
    let owed = 0; // the part of a pixel not scrolled yet

    /** Both return false at the end of the song. */
    const down = (seconds: number) => {
      owed += seconds * speed * PIXELS_PER_SECOND;
      const whole = Math.floor(owed);
      owed -= whole;
      if (whole) window.scrollBy({ top: whole, behavior: "instant" });
      const page = document.documentElement;
      return window.scrollY + window.innerHeight < page.scrollHeight - 1;
    };
    const sideways = (box: HTMLElement, seconds: number) => {
      const { page, count, columnHeight } = pageOf(box);
      if (page !== read.current.page) read.current = { page, part: 0 };
      read.current.part += seconds / pageSeconds(columnHeight, speed);
      if (read.current.part < 1) return true;
      read.current.part = 0;
      if (page + 1 >= count) return false;
      turnTo(box, page + 1);
      return true;
    };

    const step = (now: number) => {
      // Frames stop while the tab is hidden; the cap keeps the page from jumping on return.
      const seconds = Math.min(now - last, 100) / 1000;
      last = now;
      const box = pages?.current;
      if (box ? sideways(box, seconds) : down(seconds)) frame = requestAnimationFrame(step);
      else end();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [speed, pages]);
}
