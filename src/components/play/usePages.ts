import { useEffect, useState, type RefObject } from "react";
import { pageCount } from "@/lib/paging";

/** Where a two-column box stands. */
export function pageOf(box: HTMLElement) {
  const style = getComputedStyle(box);
  return {
    page: Math.round(box.scrollLeft / box.clientWidth),
    count: box.querySelectorAll(".page-stop").length,
    columnHeight: box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
  };
}

export function turnTo(box: HTMLElement, page: number) {
  box.scrollTo({ left: page * box.clientWidth, behavior: "instant" });
}

const TURNS: Record<string, number> = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 };

/** Counts the pages of a two-column box and turns them with the keyboard or a foot pedal. */
export function usePages(box: RefObject<HTMLElement | null>, end: RefObject<HTMLElement | null>, on: boolean): number {
  const [pages, setPages] = useState(1);

  useEffect(() => {
    const element = box.current;
    const last = end.current;
    if (!on || !element || !last) return;
    const measure = () => {
      const right = last.getBoundingClientRect().right - element.getBoundingClientRect().left + element.scrollLeft;
      setPages(pageCount(right, element.clientWidth));
    };
    const turn = (event: KeyboardEvent) => {
      const by = TURNS[event.key];
      if (!by || event.altKey || event.ctrlKey || event.metaKey) return;
      if ((event.target as Element).closest("select, input, dialog")) return;
      event.preventDefault();
      turnTo(element, pageOf(element).page + by);
    };
    // A new key, text size, status line or opened lesson notes can each move the end of the song.
    const size = new ResizeObserver(measure);
    size.observe(element);
    const content = new MutationObserver(measure);
    content.observe(element, { subtree: true, childList: true, characterData: true, attributes: true });
    window.addEventListener("keydown", turn);
    void document.fonts.ready.then(measure);
    return () => {
      size.disconnect();
      content.disconnect();
      window.removeEventListener("keydown", turn);
    };
  }, [box, end, on]);
  return pages;
}
