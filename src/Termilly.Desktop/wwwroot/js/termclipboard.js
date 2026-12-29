// @ts-check
// Copy and paste in a terminal: the keys (clipboardkeys.js), copy on select (Settings › Terminal) and the right-click
// menu. A paste goes through the terminal's own checks (production, several lines), which terminals.js passes in.

import { state, isRemote } from './store.js';
import { SEPARATOR, showMenu } from './popups.js';
import { clipboardAction, CLIPBOARD_ACTION } from './clipboardkeys.js';
import { underlinedLink, linkUnderMouse, fileUnderMouse } from './termlinks.js';
import { fileLinkItems } from './filelinkmenu.js';
import { showToast } from './toasts.js';
import { ICONS } from './ui.js';
import { typeInto, selectionInside } from './dom.js';
import { systemClipboard, readClipboardText } from './sysclipboard.js';
import { selectWhole, SELECT_ALL_LABEL } from './termselect.js';
import { keysOf, KEY_ID } from './keymap.js';
import { PROMPT } from './workersaid.js';

/** The word for pasting, on the menu and on the production question (terminals.js). */
export const PASTE_LABEL = 'Paste';
/** Copy on a right-click menu, and the keys its entries show (the Notepad's menu too). */
export const COPY_LABEL = 'Copy';
/** A terminal's pane, and where it names its terminal (js/panes.js createView). */
const PANE = '.pane';
const PANE_TAB = 'data-tab';
export const MENU_KEYS = Object.freeze({ copy: 'Ctrl+C', paste: 'Ctrl+V' });

/** xterm's mouse mode while no program asks for the mouse; otherwise a right-click is the program's. */
const NO_MOUSE_TRACKING = 'none';

/**
 * What a feature adds to the right-click menu after Copy and Paste (js/actions.js: open, actions, ask an agent).
 * @type {(body: HTMLElement, at: MenuAt) => import('./popups.js').MenuEntry[]}
 */
let menuExtras = () => [];

/**
 * Where a right-click menu opened: the text selected in the view it opened over, the link under the mouse, and
 * the prompt of the user's it was on (the Chat view); file: the link is a file's, which the menu has entries for.
 * @typedef {{ selection: string | null, link: string | null, file?: boolean, prompt?: Element | null }} MenuAt
 */

/**
 * What Clipboard adds right after Paste (js/clipboard.js), given how this terminal pastes.
 * @type {(body: HTMLElement, paste: (text: string) => void) => import('./popups.js').MenuEntry[]}
 */
let clipEntries = () => [];
/**
 * Who hears of a copy made here (Clipboard keeps it, with where it came from): the text, the terminal's element,
 * and whether it's a link.
 * @type {(text: string, body: HTMLElement | null, link: boolean) => void}
 */
let copied = () => {};

/**
 * Sets Clipboard's part of the right-click menu, and what hears of copies.
 * @param {typeof clipEntries} entries
 * @param {typeof copied} onCopy
 */
export function setClipHooks(entries, onCopy) {
  clipEntries = entries;
  copied = onCopy;
}

/**
 * Select all on a terminal's own right-click menu: its whole output, unless a view over it says otherwise (compact.js:
 * only the rows its drawer leaves uncovered).
 * @type {(term: any, tab: Tab | null) => unknown}
 */
let selectAllIn = term => selectWhole(term);

/**
 * Sets what Select all on a terminal's own right-click menu selects.
 * @param {typeof selectAllIn} fn
 */
export function setSelectAll(fn) {
  selectAllIn = fn;
}

/**
 * The terminal a pane's element is for, or null.
 * @param {HTMLElement} body
 * @returns {Tab | null}
 */
const tabOf = body => state.tabs.get(body.closest(PANE)?.getAttribute(PANE_TAB) ?? '') ?? null;

/**
 * Sets what the right-click menu adds after Copy and Paste.
 * @param {(body: HTMLElement, at: MenuAt) => import('./popups.js').MenuEntry[]} fn
 */
export function setMenuExtras(fn) {
  menuExtras = fn;
}

/**
 * @param {any} term xterm
 * @param {HTMLElement | null} [body] the terminal's element, to say where a copy came from
 */
function copySelection(term, body = null) {
  const text = term.getSelection();
  if (!text) return;
  systemClipboard().writeText(text).catch(() => {});
  copied(text, body, false);
}

/**
 * xterm's key hook for copying and pasting: false when the key copied or pastes, so it doesn't reach the shell.
 * A paste is left to the browser: its paste event runs the checks in terminals.js, then xterm types the text.
 * @param {any} term xterm
 * @param {KeyboardEvent} e
 */
export function clipboardKey(term, e) {
  if (e.type !== 'keydown') return true;
  // Ctrl held over a link underlines it, and Ctrl+C then copies the link, unless text is selected.
  const link = !term.hasSelection() && clipboardAction(e, true) === CLIPBOARD_ACTION.copy && !e.shiftKey ? underlinedLink() : null;
  if (link) {
    e.preventDefault();
    systemClipboard().writeText(link).catch(() => {});
    copied(link, term.element?.parentElement ?? null, true);
    showToast({ text: `Copied ${link}` });
    return false;
  }
  const action = clipboardAction(e, term.hasSelection());
  if (action === CLIPBOARD_ACTION.copy) {
    e.preventDefault();
    copySelection(term, term.element?.parentElement ?? null);
    // Ctrl+C lets go of what it copied, so the next Ctrl+C stops the program again (as in Windows Terminal).
    if (!e.shiftKey) term.clearSelection();
  }
  return !action;
}

/**
 * Copy on select, and the right-click menu: Copy (with a selection), Paste, and what features add (setMenuExtras).
 * @param {any} term xterm
 * @param {HTMLElement} body the terminal's element
 * @param {(text: string) => void} paste types `text` after the terminal's paste checks
 * @param {() => boolean} [agentHere] whether a coding agent runs there: its right-click stays Termilly's menu even when it
 *   asks for the mouse, as a full-screen agent may
 */
export function wireClipboard(term, body, paste, agentHere = () => false) {
  body.addEventListener('mouseup', () => {
    if (state.settings.terminal.copyOnSelect && term.hasSelection()) copySelection(term, body);
  });
  body.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (term.modes.mouseTrackingMode !== NO_MOUSE_TRACKING && !agentHere()) return;
    const file = fileUnderMouse(), tab = tabOf(body);
    showTerminalMenu(e, body, {
      file: file && { ...file, elsewhere: !!tab && (isRemote(tab) || !!tab.virtual) },
      selection: term.getSelection(), link: term.hasSelection() ? null : linkUnderMouse(), paste, selectAll: () => selectAllIn(term, tab),
    });
  });
}

/**
 * A terminal's right-click menu, the same in each of its views: Copy, or Copy link with nothing selected and a link under
 * the mouse (as Ctrl+C does over it), or what a file's link offers (js/filelinkmenu.js), Paste, Select all, what Clipboard adds, then what features add (setMenuExtras).
 * @param {MouseEvent} e
 * @param {HTMLElement} body the terminal's element
 * @param {{ selection: string, link: string | null, file?: import('./filelinkmenu.js').LinkedFile | null, prompt?: Element | null, paste: (text: string) => void, selectAll: () => unknown }} at what's
 *   selected, the link and the prompt under the mouse, how this view pastes, and how it selects all its text
 */
function showTerminalMenu(e, body, { selection, link, file = null, prompt = null, paste, selectAll }) {
  /** @param {string} text @param {boolean} isLink */
  const copy = (text, isLink) => {
    systemClipboard().writeText(text).catch(() => {});
    copied(text, body, isLink);
  };
  /** @type {import('./popups.js').MenuEntry} */
  const copyText = { label: COPY_LABEL, icon: ICONS.copy, hint: MENU_KEYS.copy, disabled: !selection, action: () => copy(selection, false) };
  /** @type {import('./popups.js').MenuEntry} */
  const selectAllEntry = { label: SELECT_ALL_LABEL, hint: keysOf(KEY_ID.selectAll), action: selectAll };
  /** @type {import('./popups.js').MenuEntry[]} */
  const fileItems = file ? [...fileLinkItems(file, text => copy(text, false)), SEPARATOR] : [];
  // A team member's terminal is its agent's: its text can be copied, and nothing is typed or run there by hand.
  if (tabOf(body)?.team) {
    return void showMenu([...fileItems, copyText, selectAllEntry], { x: e.clientX, y: e.clientY });
  }
  showMenu([
    ...fileItems,
    ...(file && !selection ? [] : [!selection && link
      ? { label: 'Copy link', icon: ICONS.copy, action: () => { copy(link, true); showToast({ text: `Copied ${link}` }); } }
      : copyText]),
    { label: PASTE_LABEL, icon: ICONS.paste, hint: MENU_KEYS.paste, action: () => readClipboardText().then(text => { if (text) paste(text); }).catch(() => {}) },
    selectAllEntry,
    ...clipEntries(body, paste),
    ...menuExtras(body, { selection: selection || null, link, file: !!file, prompt }),
  ], { x: e.clientX, y: e.clientY });
}

/**
 * The terminal's right-click menu over a view drawn in its place (the Compact and Minimal views, compact.js): Copy takes
 * what's selected in the view, or in its prompt box when that's where the click is; a link is the one under the mouse;
 * Paste types into the prompt box.
 * @param {HTMLElement} el the view
 * @param {HTMLElement} body the terminal's element, which the view sits in
 * @param {HTMLTextAreaElement} input the view's prompt box
 * @param {() => unknown} selectAll selects all the view holds
 * @param {(target: Element) => import('./filelinkmenu.js').LinkedFile | null} fileAt the file or folder a link leads to
 */
export function wireViewMenu(el, body, input, selectAll, fileAt) {
  el.addEventListener('contextmenu', e => {
    e.preventDefault();
    e.stopPropagation();
    const target = /** @type {Element} */ (e.target);
    const selection = target === input ? input.value.slice(input.selectionStart, input.selectionEnd) : selectedIn(el);
    const link = selection ? null : target.closest?.('[data-link]')?.getAttribute('data-link') ?? null;
    showTerminalMenu(e, body, { selection, link, file: fileAt(target), prompt: target.closest?.(PROMPT) ?? null, paste: text => typeInto(input, text), selectAll });
  });
}

/**
 * The text selected inside an element; '' when nothing is, or the selection reaches outside it (a drag that went on
 * past the view would take text the menu isn't about).
 * @param {HTMLElement} el
 */
function selectedIn(el) {
  const selection = el.ownerDocument.getSelection();
  return selectionInside(selection, el) ? selection.toString() : '';
}
