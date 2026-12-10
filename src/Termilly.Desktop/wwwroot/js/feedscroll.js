// @ts-check
// The Termilly view's scrollbar shows while it scrolls, as the Native view's (xterm's) does, whether its terminal is the
// one in use or not: Chromium leaves a scrollbar's look as it was under the mouse until something else redraws it, so
// the thumb that shows only on :hover never showed for a terminal scrolled without a click first.

/** The class that shows the thumb (css/statusbar.css). */
export const SCROLLING = 'scrolling';
/** How long the thumb stays after the last scroll, in milliseconds (xterm's scrollbar hides after as long). */
export const SHOWN_MS = 800;

/**
 * @param {{ addEventListener: (type: string, fn: () => void, options?: AddEventListenerOptions) => void,
 *   classList: { toggle: (name: string, on: boolean) => unknown } }} feed
 */
export function showScrollbarWhileScrolling(feed) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  feed.addEventListener('scroll', () => {
    feed.classList.toggle(SCROLLING, true);
    clearTimeout(timer);
    timer = setTimeout(() => feed.classList.toggle(SCROLLING, false), SHOWN_MS);
  }, { passive: true });
}
