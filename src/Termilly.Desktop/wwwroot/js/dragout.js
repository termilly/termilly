// @ts-check
// When a dragged terminal or panel goes out into a window of its own (js/panes.js): once a fifth of it has left where it
// was, unless it is over somewhere else it can land.

/** The share of it that must be out of where it was. */
export const OUT_SHARE = 0.2;

/**
 * Whether something the size of `from`, moved by dx, dy, has OUT_SHARE or more of itself out of where it was.
 * @param {{ width: number, height: number }} from its size where it was
 * @param {number} dx
 * @param {number} dy
 */
export function movedOut(from, dx, dy) {
  const area = from.width * from.height;
  if (area <= 0) return false;
  const kept = Math.max(0, from.width - Math.abs(dx)) * Math.max(0, from.height - Math.abs(dy));
  return area - kept >= area * OUT_SHARE;
}
