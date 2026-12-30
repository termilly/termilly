// @ts-check
// The wheel turned over something that lies on a list or beside it, which the browser doesn't scroll the list for: the
// room at a chat's sides in Focus (js/focuschat.js), and a drawn scrollbar's thumb (js/overlayscroll.js).

/** A wheel turned by lines (WheelEvent.DOM_DELTA_LINE) scrolls this far a line. */
export const WHEEL_LINE_PX = 16;
const DOM_DELTA_LINE = 1;
/** A turn at least this far is a mouse wheel's, which the browser glides through; a touchpad's many small ones it follows at once. */
const GLIDE_FROM_PX = 40;
/** Told when a glide is over. */
const SCROLL_END = 'scrollend';

/** How far down a wheel's turn goes. @param {{ deltaY: number, deltaMode: number }} e */
export const wheelPx = e => (e.deltaMode === DOM_DELTA_LINE ? e.deltaY * WHEEL_LINE_PX : e.deltaY);

/**
 * Whether `n` can scroll further the way the wheel goes.
 * @param {Element} n
 * @param {number} deltaY
 */
export function canScroll(n, deltaY) {
  if (n.scrollHeight <= n.clientHeight) return false;
  const { overflowY } = /** @type {Window} */ (n.ownerDocument.defaultView ?? window).getComputedStyle(n);
  if (overflowY !== 'auto' && overflowY !== 'scroll') return false;
  return deltaY < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1;
}

/**
 * Whether something from `from` up to `top` can scroll further the way the wheel goes.
 * @param {Element} from
 * @param {Element} top
 * @param {number} deltaY
 */
export function scrollsWithin(from, top, deltaY) {
  for (let n = /** @type {Element | null} */ (from); n && n !== top.parentElement; n = n.parentElement) {
    if (canScroll(n, deltaY)) return true;
  }
  return false;
}

/** Whether a turn goes up from the list's end, or from less than itself over it. @param {HTMLElement} list @param {number} by */
const leavesEnd = (list, by) => by < 0 && list.scrollHeight - list.clientHeight - list.scrollTop < -by;

/**
 * Has the wheel over any of `overs` scroll the list they lie on now, unless something in there can scroll that way itself.
 * @param {HTMLElement[]} overs
 * @param {() => HTMLElement} listNow
 */
export function passWheel(overs, listNow) {
  /** Where the glide goes, so turns that come before it ends add up. @type {number | null} */
  let goal = null;
  /** The list last scrolled. @type {HTMLElement | null} */
  let last = null;
  const ended = () => { goal = null; };
  /** @param {number} by */
  const scroll = by => {
    const list = listNow();
    if (list !== last) {
      last?.removeEventListener(SCROLL_END, ended);
      list.addEventListener(SCROLL_END, ended, { passive: true });
      last = list;
      goal = null;
    }
    const top = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, (goal ?? list.scrollTop) + by));
    // A list that follows its end is put back there by each new line until it's well away: no slow start from there.
    const glides = Math.abs(by) >= GLIDE_FROM_PX && !leavesEnd(list, by);
    goal = glides ? top : null;
    if (glides) list.scrollTo({ top, behavior: 'smooth' });
    else list.scrollTop = top;
  };
  for (const over of overs) {
    over.addEventListener('wheel', e => {
      if (!e.ctrlKey && e.deltaY && !scrollsWithin(/** @type {Element} */ (e.target), over, e.deltaY)) scroll(wheelPx(e));
    }, { passive: true });
  }
}
