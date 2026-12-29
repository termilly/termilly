// @ts-check
// The small buttons under the Chat view's box (js/compactcomposer.js): / types itself, so the box lists the
// commands as if the user had typed it; @ opens the system's file dialog in the agent's folder and names the picked
// files in the box (where the agent's files aren't on this computer it types itself, for the box's own list); the saved prompts, in a menu over the button; and a copy of what
// the box holds.

import { ICONS, COPIED } from './ui.js';
import { find } from './dom.js';
import { showMenu, placeAgain, SIDE, SEPARATOR } from './popups.js';
import { WINDOW_EDGE } from './menutab.js';
import { BOX_KEY, typedKey, roomAbove, mention, withMentions } from './compactkeyrules.js';
import { pickFiles } from './dialogs.js';
import { isRemote } from './store.js';
import { chatKind } from './chatagent.js';
import { agentKind } from './agentkinds.js';
import { showToast } from './toasts.js';
import { copyOut } from './textmenu.js';
import { INPUT, KEY_BUTTONS, PROMPTS_BUTTON, COPY_BUTTON } from './compactcomposer.js';
import { boxText } from './boxfileview.js';
import { promptPicks, usePrompt } from './compactsnippets.js';
import { openSnippetsWindow, MANAGE_SNIPPETS } from './snippetswindow.js';

/** Who copied, as Clipboard shows it. */
const SOURCE = 'Prompt box';
const NO_PROMPTS = 'No saved prompts';
/** The prompts' menu: no wider than the window, and it scrolls in the room over its button (css/statusbar.css). */
const PROMPTS_MENU = 'cv-prompts-menu';
/** Between the menu and its button, in px. */
const MENU_GAP = 6;

/**
 * The menu's rows: each saved prompt (no icon, it would be the same on every row), then the way to the Snippets window.
 * @param {{ value: string, label: string, detail: string }[]} picks
 * @param {(id: string) => unknown} use takes the picked prompt
 * @param {() => unknown} manage
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const promptRows = (picks, use, manage) => [
  ...(picks.length
    ? picks.map(p => ({ label: p.label, detail: p.detail, action: () => use(p.value) }))
    : [{ label: NO_PROMPTS, disabled: true }]),
  SEPARATOR,
  { label: MANAGE_SNIPPETS, icon: ICONS.settings, action: manage },
];

/**
 * The box's text with the files picked in the system's dialog named at the caret; null when none was picked.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {HTMLTextAreaElement} input
 * @param {() => number} caret
 */
async function pickedFiles(tab, el, input, caret) {
  const folder = tab.agent?.folder ?? tab.cwd ?? tab.lastCwd ?? null;
  // Over the window the view is in: a terminal in a window of its own has that window's name.
  const paths = await pickFiles(folder ?? undefined, el.ownerDocument === document ? undefined : el.ownerDocument.defaultView?.name);
  return paths.length ? withMentions(input.value, caret(), paths.map(p => mention(p, folder))) : null;
}

/**
 * Wires the small buttons of a view.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {() => void} openCommands for an agent whose "/" commands are its own screens (agentkinds.js listsCommands):
 *   "/" typed into it, its terminal shown (nativecommands.js)
 */
export function wireTools(tab, el, openCommands) {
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
    button.addEventListener('click', async () => {
      if (input.readOnly) return;
      const key = button.dataset.key ?? '';
      if (key === BOX_KEY.command && !input.value.trim() && agentKind(chatKind(tab)).listsCommands) {
        openCommands();
        return;
      }
      const caret = () => input.selectionStart ?? input.value.length;
      const typed = key === BOX_KEY.file && !isRemote(tab) && !tab.virtual ? await pickedFiles(tab, el, input, caret) : typedKey(input.value, caret(), key);
      if (!typed) return;
      input.value = typed.text;
      input.focus();
      input.setSelectionRange(typed.caret, typed.caret);
      input.dispatchEvent(new Event('input'));
    });
  }
  find(el, COPY_BUTTON).addEventListener('click', () => {
    if (!input.value) return;
    copyOut(boxText(input), SOURCE);
    showToast({ text: COPIED }, el.ownerDocument);
  });
}
