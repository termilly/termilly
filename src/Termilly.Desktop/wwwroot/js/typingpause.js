// @ts-check
// When a search box searches: at every key while searching is fast (as it always did), but once a search has been
// slow (a big history), only when typing pauses, so the letters show at once instead of each waiting on a search. The
// searching line shows from the key until the results are in. Used by the search window (js/palette.js).

/** How long typing pauses before a slow search runs. */
const PAUSE_MS = 150;
/** A search that took longer than this is slow: the next keys wait for a pause. */
const SLOW_MS = 50;

/**
 * @typedef {{ set: (fn: () => void, ms: number) => number, clear: (id: number) => void }} Timers
 * @typedef {{ typed: () => void, flush: () => void, runNow: () => void, refresh: () => void, cancel: () => void }} TypingPause
 */

/** @type {Timers} */
const WINDOW_TIMERS = { set: (fn, ms) => window.setTimeout(fn, ms), clear: id => window.clearTimeout(id) };

/**
 * @param {{ run: () => void, show: (searching: boolean) => void, now?: () => number, timers?: Timers }} parts
 *   run: the search; show: the searching line on or off; now and timers: the clock (a test's own).
 * @returns {TypingPause}
 */
export function typingPause({ run, show, now = () => performance.now(), timers = WINDOW_TIMERS }) {
  let waiting = 0;
  let lastTook = 0;
  const go = () => {
    waiting = 0;
    const start = now();
    run();
    lastTook = now() - start;
    show(false);
  };
  const stop = () => {
    if (waiting) timers.clear(waiting);
    waiting = 0;
  };
  return {
    /** A key changed the text: search now if searching is fast, else once typing pauses. */
    typed() {
      if (lastTook <= SLOW_MS && !waiting) {
        go();
        return;
      }
      stop();
      show(true);
      waiting = timers.set(go, PAUSE_MS);
    },
    /** A key acts on the results (Enter, the arrows): a search still waiting runs first. */
    flush() {
      if (!waiting) return;
      stop();
      go();
    },
    /** Search now, whatever waits (the window opens, a filter changes). */
    runNow() {
      stop();
      go();
    },
    /** What's searched changed (the host answered): search again now, unless a search waits anyway and will. */
    refresh() {
      if (!waiting) go();
    },
    /** The window closes: nothing waits any more. */
    cancel() {
      stop();
      show(false);
    },
  };
}
