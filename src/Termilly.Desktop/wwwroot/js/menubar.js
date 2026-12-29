// @ts-check
// The menu bar's side in the page (macOS): an item runs its shortcut's own code (js/keycommands.js) in the window in
// front, and the host is told which items can't be done now, so it greys them out.

import { PAGE, HOST } from './protocol.js';
import { send, onHost, mac } from './host.js';
import { MENU_COMMAND } from './constants.js';
import { on, EVENTS } from './store.js';
import { isCovered } from './panes.js';
import { WS_LAYER, TOOL_PANE } from './workspacelayer.js';
import { canChangeFrom, canSplitFrom } from './keycommands.js';
import { canSelectFrom, selectAllFrom } from './menuselect.js';
import { frontDoc, inEachDocument } from './windows.js';

/** @typedef {import('./keycommands.js').KeysIn} KeysIn */

/** The commands that split a terminal: greyed out where there's none to split, though their keys open one there. */
const SPLITS = /** @type {readonly string[]} */ ([MENU_COMMAND.splitRight, MENU_COMMAND.splitDown]);
/** What can change which terminal has the keys, or whether it may be changed. */
const CHANGES = [EVENTS.focus, EVENTS.workspaces, EVENTS.tabClosed, EVENTS.teamPage, EVENTS.newWorkspacePage, EVENTS.settingsPage];
const FOCUS_MOVES = ['focusin', 'focusout', 'visibilitychange'];

/**
 * Where a key would go now: the focused element of the window in front, or its document. The keys can still be in a
 * terminal a page has just covered: that one is out of sight, so it isn't the menu's. Null while every
 * window is minimized: the commands for a terminal have none then.
 * @returns {KeysIn}
 */
function keysNow() {
  const doc = frontDoc();
  if (!doc) return null;
  const focused = doc.activeElement;
  return focused && !(isCovered() && focused.closest(`.${WS_LAYER}`) && !focused.closest(`.${TOOL_PANE}`)) ? focused : doc;
}

/**
 * Starts running the menu bar's commands, and on macOS telling the host what can be done.
 * @param {(id: string, keysIn: KeysIn) => unknown} runKeyCommand runs a shortcut by its id (keyCommands)
 * @param {Record<string, (keysIn: KeysIn) => unknown>} textSize the text size's commands by id: their keys aren't in the keymap
 */
export function initMenuBar(runKeyCommand, textSize) {
  onHost(HOST.menuCommand, ({ id }) => {
    if (!(/** @type {readonly string[]} */ (MENU_COMMAND.all)).includes(id)) return;
    const keysIn = keysNow();
    if (Object.hasOwn(textSize, id)) return void textSize[id](keysIn);
    if (id === MENU_COMMAND.selectAllText) return selectAllFrom(keysIn);
    if (SPLITS.includes(id) && !canSplitFrom(keysIn)) return;
    runKeyCommand(id, keysIn);
  });
  if (mac) tellWhatCanBeDone();
}

/** Tells the host what can be done: now, and whenever it changes. */
function tellWhatCanBeDone() {
  /** @type {{ canChange: boolean, canSplit: boolean, canSelect: boolean } | null} */
  let told = null;
  let waiting = false;
  const tell = () => {
    waiting = false;
    const keysIn = keysNow();
    const now = { canChange: canChangeFrom(keysIn), canSplit: canSplitFrom(keysIn), canSelect: canSelectFrom(keysIn) };
    if (told && told.canChange === now.canChange && told.canSplit === now.canSplit && told.canSelect === now.canSelect) return;
    told = now;
    send(PAGE.menuState, now);
  };
  // Once what's happening is over: the focus is nowhere while it moves, and a terminal's change tells several times.
  // Not on a frame: the main window draws none while it's minimized and another window is in front.
  const tellSoon = () => {
    if (waiting) return;
    waiting = true;
    setTimeout(tell, 0);
  };
  for (const event of CHANGES) on(event, tellSoon);
  inEachDocument(doc => {
    for (const type of FOCUS_MOVES) doc.addEventListener(type, tellSoon);
    // A window coming to the front with nothing focused in it.
    doc.defaultView?.addEventListener('focus', tellSoon);
    tellSoon();
  });
}
