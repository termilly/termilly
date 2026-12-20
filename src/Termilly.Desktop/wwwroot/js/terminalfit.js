// @ts-check
// Fitting terminals to their panes while the window, the sidebar or a split changes size. Wrapping a terminal's
// history again at a new width costs time in proportion to its length (tens of milliseconds for a few thousand lines),
// and every workspace stays laid out (css/panes.css), so fitting them all each frame made resizing lag. Now, while
// the size goes on changing, the terminals in sight follow each frame, a long history takes its new width once the
// size settles, and the terminals out of sight are fitted after that, one a frame. A single change (a workspace
// switched to, a terminal split or moved) fits those in sight fully at once. A terminal wholly covered by its agent's
// view (js/terminalcover.js) doesn't follow at all, and takes its size once that settles: each new height has it size its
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
 * @param {{ cols: number, rows: number } | null} size
 */
export function fitTerminal(tab, live, size = tab.view?.fit?.proposeDimensions() ?? null) {
  const view = tab.view;
  const term = view?.term;
  if (!term || !size || Number.isNaN(size.cols) || Number.isNaN(size.rows)) return;
  const keepWidth = live && size.cols !== term.cols && term.buffer.active.length > LIVE_REWRAP_LINES;
  const cols = keepWidth ? term.cols : size.cols;
  if (cols === term.cols && size.rows === term.rows) return;
  const shown = keepTermScroll(term);
  // Same clear as FitAddon.fit, without reading computed dimensions a second time.
  if (!keepWidth) term._core?._renderService?.clear();
  term.resize(cols, size.rows);
  shown();
}

/**
 * @typedef {{
 *   tabs: () => Iterable<Tab>,
 *   inSight: (tab: Tab) => boolean,
 *   waits: (tab: Tab) => boolean,
 *   held?: (tab: Tab) => boolean,
 *   fit: typeof fitTerminal,
 *   frame: (f: () => void) => number,
 *   cancelFrame: (n: number) => void,
 *   later: (f: () => void, ms: number) => number,
 *   cancelLater: (n: number) => void,
 *   now: () => number,
 * }} FitParts
 */

/**
 * Fits terminals side by side. Every pane's dimensions are read before resizing any terminal invalidates layout.
 * @param {FitParts['fit']} fit @param {Tab[]} group @param {boolean} live
 */
function fitTogether(fit, group, live) {
  const sizes = group.map(tab => tab.view?.fit?.proposeDimensions() ?? null);
  group.forEach((tab, i) => fit(tab, live, sizes[i]));
}

/**
 * The function that asks for a fit: many calls in a frame fit once.
 * @param {FitParts} parts
 * @returns {(scope?: Set<string>) => void}
 */
export function fitScheduler({ tabs, inSight, waits, held = () => false, fit, frame, cancelFrame, later, cancelLater, now }) {
  let queued = false;
  let settleId = 0;
  let restId = 0;
  let fittedAt = -Infinity;
  /** @type {Set<string> | undefined} */
  let pending;
  /** @param {Tab[]} group @param {boolean} live */
  const fitGroup = (group, live) => fitTogether(fit, group, live);
  /** @param {Tab[]} queue */
  const fitRest = queue => {
    const tab = queue.shift();
    if (!tab) return;
    // Asked again: closed meanwhile, or a phone took its size (js/phone.js).
    if ([...tabs()].includes(tab)) fit(tab, false);
    restId = frame(() => fitRest(queue));
  };
  const settle = () => {
    // One moving into its new place (js/layoutmotion.js) is fitted once it gets there, which asks again.
    const all = [...tabs()].filter(tab => !held(tab));
    const visible = new Set(all.filter(inSight));
    const rest = all.filter(tab => !visible.has(tab));
    fitGroup([...visible], false);
    restId = frame(() => fitRest(rest));
  };
  return scope => {
    cancelFrame(restId);
    cancelLater(settleId);
    settleId = later(settle, SETTLE_MS);
    // A full request wins over a divider drag in the same frame.
    if (queued) {
      if (!scope) pending = undefined;
      else if (pending && pending !== scope) pending = new Set([...pending, ...scope]);
      return;
    }
    pending = scope;
    // Calls before the first frame are still one change; once a frame has fitted, more are the size going on changing.
    const live = now() - fittedAt < SETTLE_MS;
    queued = true;
    frame(() => {
      queued = false;
      fittedAt = now();
      const group = [...tabs()].filter(tab => (!pending || pending.has(tab.id)) && inSight(tab) && !waits(tab) && !held(tab));
      pending = undefined;
      fitGroup(group, live);
    });
  };
}
