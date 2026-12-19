// @ts-check
// Every scrollbar shows while its list scrolls, as the terminal's (xterm's) does, whether it is under the mouse or not:
// Chromium leaves a scrollbar's look as it was under the mouse until something else redraws it, so a thumb that shows
// only on :hover never showed for a list scrolled without a click first (css/scrollbars.css).

/** The class that shows the thumb (css/scrollbars.css). */
export const SCROLLING = 'scrolling';
/** How long the thumb stays after the last scroll, in milliseconds (xterm's scrollbar hides after as long). */
export const SHOWN_MS = 800;

/**
 * Marks whatever scrolls in a document: the main window's, or a detached window's (js/windows.js).
 * @param {{ addEventListener: (type: string, fn: (e: { target: any }) => void, options?: AddEventListenerOptions) => void }} doc
 */
export function showScrollbarsWhileScrolling(doc) {
  /** @type {WeakMap<object, ReturnType<typeof setTimeout>>} */
  const timers = new WeakMap();
  // Scroll events don't bubble: caught on the way down, every list's reach the document.
  doc.addEventListener('scroll', e => {
    const list = e.target;
    if (!list?.classList) return;
    list.classList.toggle(SCROLLING, true);
    clearTimeout(timers.get(list));
    timers.set(list, setTimeout(() => list.classList.toggle(SCROLLING, false), SHOWN_MS));
  }, { capture: true, passive: true });
}
