// @ts-check
// The two small buttons beside the Termilly view's box (js/compactcomposer.js): the saved prompts, in a menu over the
// button, and a copy of what the box holds.

import { ICONS, COPIED } from './ui.js';
import { find } from './dom.js';
import { showMenu, SIDE, SEPARATOR } from './popups.js';
import { showToast } from './toasts.js';
import { copyOut } from './textmenu.js';
import { INPUT, PROMPTS_BUTTON, COPY_BUTTON } from './compactcomposer.js';
import { promptPicks, usePrompt } from './compactsnippets.js';
import { openSnippetsWindow } from './snippetswindow.js';

/** Who copied, as Clipboard shows it. */
const SOURCE = 'Prompt box';
const NO_PROMPTS = 'No saved prompts';
const MANAGE = 'Manage snippets';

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
    showMenu(promptRows(promptPicks(tab, ''), use, () => openSnippetsWindow()), prompts, { side: SIDE.above });
  });
  find(el, COPY_BUTTON).addEventListener('click', () => {
    if (!input.value) return;
    copyOut(input.value, SOURCE);
    showToast({ text: COPIED }, el.ownerDocument);
  });
}
