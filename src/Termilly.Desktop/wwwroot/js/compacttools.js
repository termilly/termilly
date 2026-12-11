// @ts-check
// The small buttons beside the Termilly view's box (js/compactcomposer.js): / and @ type themselves, so the box lists
// commands or files as if the user had typed them; the saved prompts, in a menu over the button; and a copy of what
// the box holds.

import { ICONS, COPIED } from './ui.js';
import { find } from './dom.js';
import { showMenu, placeAgain, SIDE, SEPARATOR } from './popups.js';
import { WINDOW_EDGE } from './menutab.js';
import { typedKey, roomAbove } from './compactkeyrules.js';
import { showToast } from './toasts.js';
import { copyOut } from './textmenu.js';
import { INPUT, KEY_BUTTONS, PROMPTS_BUTTON, COPY_BUTTON } from './compactcomposer.js';
import { promptPicks, usePrompt } from './compactsnippets.js';
import { openSnippetsWindow } from './snippetswindow.js';

/** Who copied, as Clipboard shows it. */
const SOURCE = 'Prompt box';
const NO_PROMPTS = 'No saved prompts';
const MANAGE = 'Manage snippets';
/** The prompts' menu: no wider than the window, and it scrolls in the room over its button (css/statusbar.css). */
const PROMPTS_MENU = 'cv-prompts-menu';
/** Between the menu and its button, in px. */
const MENU_GAP = 6;

/**
 * The menu's rows: each saved prompt, then the way to the Snippets window.
 * @param {{ value: string, label: string, detail: string }[]} picks
 * @param {(id: string) => unknown} use takes the picked prompt
 * @param {() => unknown} manage
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const promptRows = (picks, use, manage) => [
  ...(picks.length
    ? picks.map(p => ({ label: p.label, detail: p.detail, icon: ICONS.snippet, action: () => use(p.value) }))
    : [{ label: NO_PROMPTS, disabled: true }]),
  SEPARATOR,
  { label: MANAGE, icon: ICONS.settings, action: manage },
];

/**
 * Wires the two buttons of a view.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 */
export function wireTools(tab, el) {
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  const prompts = find(el, PROMPTS_BUTTON);
  prompts.addEventListener('click', () => {
    const use = (/** @type {string} */ id) => usePrompt(tab, id).then(() => input.focus());
    const menu = showMenu(promptRows(promptPicks(tab, ''), use, () => openSnippetsWindow()), prompts, { side: SIDE.above, className: PROMPTS_MENU });
    // However many prompts there are, it ends over the button: without this a long list drops below it, over the box.
    menu.style.maxHeight = `${roomAbove(prompts.getBoundingClientRect().top, WINDOW_EDGE, MENU_GAP)}px`;
    placeAgain(menu);
  });
  for (const button of /** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(KEY_BUTTONS))) {
    // The box keeps the keyboard: its list of commands or files closes when it loses it.
    button.addEventListener('mousedown', e => e.preventDefault());
    button.addEventListener('click', () => {
      if (input.readOnly) return;
      const typed = typedKey(input.value, input.selectionStart ?? input.value.length, button.textContent ?? '');
      if (!typed) return;
      input.value = typed.text;
      input.focus();
      input.setSelectionRange(typed.caret, typed.caret);
      input.dispatchEvent(new Event('input'));
    });
  }
  find(el, COPY_BUTTON).addEventListener('click', () => {
    if (!input.value) return;
    copyOut(input.value, SOURCE);
    showToast({ text: COPIED }, el.ownerDocument);
  });
}
