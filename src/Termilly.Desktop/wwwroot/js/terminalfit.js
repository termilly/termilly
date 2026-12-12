// @ts-check
// Fitting terminals to their panes while the window, the sidebar or a split changes size. Wrapping a terminal's
// history again at a new width costs time in proportion to its length (tens of milliseconds for a few thousand lines),
// and every workspace stays laid out (css/panes.css), so fitting them all each frame made resizing lag. Now, while
// the size goes on changing, the terminals in sight follow each frame, a long history takes its new width once the
// size settles, and the terminals out of sight are fitted after that, one a frame. A single change (a workspace
// switched to, a terminal split or moved) fits those in sight fully at once. A terminal wholly covered by its agent's
// view (js/terminalcover.js) doesn't follow at all while the size goes on changing: each new height has it size its
// drawing surface again (on Windows about 3 ms a terminal, of a frame's 7), for rows nobody sees.
import { keepTermScroll } from './scrollkeep.js';

/** A history longer than this keeps its width until the size settles (VS Code does the same). */
export const LIVE_REWRAP_LINES = 200;
/** How long the size must stay put before long histories are wrapped again. */
export const SETTLE_MS = 150;

/**
 * Fits one terminal to its pane, still showing the same top line (or its end). Live, a long history only takes its
 * new height: the width, which wraps it again, waits.
 * @param {Tab} tab
 * @param {boolean} live
 */
export function fitTerminal(tab, live) {
  const view = tab.view;
  const term = view?.term;
  const size = view?.fit?.proposeDimensions();
  if (!term || !size || Number.isNaN(size.cols) || Number.isNaN(size.rows)) return;
  const keepWidth = live && size.cols !== term.cols && term.buffer.active.length > LIVE_REWRAP_LINES;
  const cols = keepWidth ? term.cols : size.cols;
  if (cols === term.cols && size.rows === term.rows) return;
  const shown = keepTermScroll(term);
  if (keepWidth) term.resize(cols, size.rows);
  else view.fit.fit();
  shown();
}

/**
 * @typedef {{
 *   tabs: () => Iterable<Tab>,
 *   inSight: (tab: Tab) => boolean,
 *   waits: (tab: Tab) => boolean,
 *   fit: (tab: Tab, live: boolean) => void,
 *   frame: (f: () => void) => number,
 *   cancelFrame: (n: number) => void,
 *   later: (f: () => void, ms: number) => number,
 *   cancelLater: (n: number) => void,
 *   now: () => number,
 * }} FitParts
 */

/**
 * The function that asks for a fit: many calls in a frame fit once.
 * @param {FitParts} parts
 * @returns {() => void}
 */
export function fitScheduler({ tabs, inSight, waits, fit, frame, cancelFrame, later, cancelLater, now }) {
  let frameId = 0;
  let settleId = 0;
  let restId = 0;
  let fittedAt = -Infinity;
  const shown = () => [...tabs()].filter(inSight);
  /** @param {Tab[]} queue */
  const fitRest = queue => {
    const tab = queue.shift();
    if (!tab) return;
    // Asked again: closed meanwhile, or a phone took its size (js/phone.js).
    if ([...tabs()].includes(tab)) fit(tab, false);
    restId = frame(() => fitRest(queue));
  };
  const settle = () => {
    for (const tab of shown()) fit(tab, false);
    const rest = [...tabs()].filter(tab => !inSight(tab));
    restId = frame(() => fitRest(rest));
  };
  return () => {
    cancelFrame(frameId);
    cancelFrame(restId);
    cancelLater(settleId);
    // Calls before the first frame are still one change; once a frame has fitted, more are the size going on changing.
    const live = now() - fittedAt < SETTLE_MS;
    frameId = frame(() => {
      fittedAt = now();
      for (const tab of shown()) if (!(live && waits(tab))) fit(tab, live);
    });
    settleId = later(settle, SETTLE_MS);
  };
}
