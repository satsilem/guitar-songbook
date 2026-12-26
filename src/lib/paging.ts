// Sums for the two-column pages. Pure functions.

/** Pages needed for content that ends `contentRight` pixels from the start. */
export function pageCount(contentRight: number, pageWidth: number): number {
  return Math.max(1, Math.ceil((contentRight - 1) / pageWidth)); // 1 px for rounding
}

export const PIXELS_PER_SECOND = 8; // for each step of auto-scroll speed

/** How long two columns take to read at the pace one column scrolls. */
export function pageSeconds(columnHeight: number, speed: number): number {
  return (2 * columnHeight) / (speed * PIXELS_PER_SECOND);
}
