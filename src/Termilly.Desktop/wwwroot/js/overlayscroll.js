// @ts-check
// A scrollbar drawn over a list's right edge, as the terminal's (xterm's) is, instead of the browser's, which keeps room
// of its own beside the list: in the sidebar a Full row highlight then stopped short of the line once the list scrolled.
// The look is css/scrollbars.css's; the thumb shows under the mouse and while the list scrolls (js/feedscroll.js).

/** The list's class: its own scrollbar hidden (css/scrollbars.css). */
export const OVERLAY_SCROLL = 'overlay-scroll';
/** The drawn thumb's class. */
export const OVERLAY_THUMB = 'overlay-thumb';
/** The thumb's class while it is dragged: it stays shown, in its pressed colour. */
export const DRAGGING = 'dragging';
/** The shortest thumb, so a long list's can still be grabbed. */
export const MIN_THUMB_PX = 20;
/** A wheel turned by lines (WheelEvent.DOM_DELTA_LINE) scrolls this far a line. */
export const WHEEL_LINE_PX = 16;
const DOM_DELTA_LINE = 1;

/** @typedef {{ scrollTop: number, scrollHeight: number, clientHeight: number }} ScrollMetrics */
/** @typedef {() => number} RoomAbove the height of the rows that stay put at the list's top: the scrollbar starts under them */
/** @typedef {{ shown: boolean, top: number, height: number }} Thumb */

/**
 * @param {ScrollMetrics} m
 * @param {number} [above] the height of the rows that stay put at the top
 * @returns {Thumb} where the thumb goes, from the list's top
 */
export function thumbFor({ scrollTop, scrollHeight, clientHeight }, above = 0) {
  const hidden = scrollHeight - clientHeight;
  const track = clientHeight - above;
  if (hidden <= 0 || track <= MIN_THUMB_PX) return { shown: false, top: 0, height: 0 };
  const height = Math.max(MIN_THUMB_PX, Math.round(track * track / (scrollHeight - above)));
  const top = above + Math.round(scrollTop / hidden * (track - height));
  return { shown: true, top, height };
}

/**
 * @param {number} startScrollTop where the list was when the drag began
 * @param {number} movedPx how far the pointer has moved down since (up is negative)
 * @param {ScrollMetrics} m
 * @param {number} [above] the height of the rows that stay put at the top
 */
export function scrollTopAfterDrag(startScrollTop, movedPx, m, above = 0) {
  const hidden = m.scrollHeight - m.clientHeight;
  const room = m.clientHeight - above - thumbFor(m, above).height;
  const top = startScrollTop + (room > 0 ? movedPx * hidden / room : 0);
  return Math.min(hidden, Math.max(0, top));
}

/** @param {HTMLElement} thumb @param {HTMLElement} list @param {RoomAbove} above */
function wireDrag(thumb, list, above) {
  thumb.addEventListener('pointerdown', down => {
    // One drag at a time: a second finger on the thumb is left alone.
    if (down.button !== 0 || thumb.classList.contains(DRAGGING)) return;
    down.preventDefault();
    thumb.setPointerCapture(down.pointerId);
    thumb.classList.add(DRAGGING);
    const start = list.scrollTop;
    /** @param {PointerEvent} e */
    const move = e => { if (e.pointerId === down.pointerId) list.scrollTop = scrollTopAfterDrag(start, e.clientY - down.clientY, list, above()); };
    const up = () => {
      thumb.classList.remove(DRAGGING);
      thumb.removeEventListener('pointermove', move);
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('lostpointercapture', up, { once: true });
  });
  // The thumb sits beside the list, not in it: a wheel turned over it scrolls the list all the same.
  thumb.addEventListener('wheel', e => {
    list.scrollTop += e.deltaMode === DOM_DELTA_LINE ? e.deltaY * WHEEL_LINE_PX : e.deltaY;
  }, { passive: true });
}

/**
 * Draws the list's scrollbar over its right edge. The thumb goes right after the list, in its positioned parent.
 * @param {HTMLElement} list
 * @param {RoomAbove} [above]
 */
export function overlayScrollbar(list, above = () => 0) {
  list.classList.add(OVERLAY_SCROLL);
  const thumb = document.createElement('div');
  thumb.className = OVERLAY_THUMB;
  list.after(thumb);
  const place = () => {
    const { shown, top, height } = thumbFor(list, above());
    thumb.hidden = !shown;
    if (!shown) return;
    thumb.style.top = `${list.offsetTop + top}px`;
    thumb.style.height = `${height}px`;
  };
  list.addEventListener('scroll', place, { passive: true });
  // The list grows and shrinks as rows come and go, and with the window: once a frame, however often it is redrawn.
  let pending = 0;
  const placeSoon = () => { pending ||= requestAnimationFrame(() => { pending = 0; place(); }); };
  new ResizeObserver(placeSoon).observe(list);
  new MutationObserver(placeSoon).observe(list, { childList: true, subtree: true });
  wireDrag(thumb, list, above);
  place();
}
