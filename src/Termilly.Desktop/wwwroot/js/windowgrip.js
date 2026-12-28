// @ts-check
// The bars that move the main window: the title bar, and the Workspaces bar, which is what's left at the top while the
// title bar hides itself (js/titlebarhover.js). Held by an empty spot they move it; a double-click there maximizes it.

import { send } from './host.js';
import { PAGE } from './protocol.js';
import { WINDOW_ACTION } from './constants.js';
import { byId, find, targetOf, SIDE_OPEN, SIDEBAR_ID, TITLEBAR_ID } from './dom.js';

/** A bar's buttons: real ones, and ones only some layouts make buttons (Minimal's workspace, js/minimal.js). */
export const BAR_BUTTON = 'button, [role="button"]';
/** What keeps its own clicks. */
const NOT_A_GRIP = `${BAR_BUTTON}, .searchbox`;

/**
 * A press on what moves the window: it moves it, the second of a double-click maximizes it.
 * @param {MouseEvent} e
 */
export const pressOnGrip = e => send(PAGE.window, { action: e.detail === 2 ? WINDOW_ACTION.maximize : WINDOW_ACTION.drag });

/** @param {HTMLElement} bar */
function movesWindow(bar) {
  bar.addEventListener('mousedown', e => {
    if (e.button !== 0 || targetOf(e).closest(NOT_A_GRIP)) return;
    pressOnGrip(e);
  });
}

movesWindow(byId(TITLEBAR_ID));
movesWindow(find(document, `#${SIDEBAR_ID} ${SIDE_OPEN} > .side-head`));
