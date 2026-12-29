// @ts-check
// Settings › Appearance › Layout › Scrollbars: Standard, or Minimal, a thin line. The root says which to css/scrollbars.css,
// and windows of their own copy it (js/windows.js). A right-click on any scrollbar offers the same choice.

import { state, on, getSetting, EVENTS } from './store.js';
import { setSetting } from './preferences.js';
import { inEachDocument } from './windows.js';
import { showMenu } from './popups.js';
import { targetOf } from './dom.js';
import { SCROLLBARS_PICK, scrollbarsOf, isOnScrollbar } from './scrollbarrules.js';

/** What a scrollbar can be in that stays open under its menu. */
const POPOVER = '.popover';
/** What stays over the page, and its menus with it, while open. */
const DIALOG = 'dialog[open]';
/** A menu's choice, which has the keys once it opens. */
const MENU_ROW = '.menu-row:not(:disabled)';

function apply() {
  const look = scrollbarsOf(state.settings.interface);
  const root = document.documentElement;
  if (look) root.dataset.scrollbars = look;
  else delete root.dataset.scrollbars;
}

/** @returns {import('./popups.js').MenuEntry[]} */
function menuItems() {
  const now = getSetting(SCROLLBARS_PICK.key);
  return [
    { label: SCROLLBARS_PICK.label, heading: true },
    ...SCROLLBARS_PICK.options.map(([look, label]) => ({ label, picked: look === now, action: () => setSetting(SCROLLBARS_PICK.key, look) })),
  ];
}

/**
 * On a scrollbar the menu is the scrollbar's, not that of the list or terminal it scrolls.
 * @param {MouseEvent} e
 */
function rightClicked(e) {
  const target = targetOf(e);
  if (!isOnScrollbar(target, e)) return;
  e.preventDefault();
  e.stopPropagation();
  const menu = showMenu(menuItems(), { x: e.clientX, y: e.clientY }, { nested: !!target.closest(POPOVER) });
  // Nothing outside an open dialog shows over it or can be clicked: its scrollbar's menu goes in it.
  const dialog = target.closest(DIALOG);
  if (!dialog) return;
  dialog.append(menu);
  /** @type {HTMLElement | null} */ (menu.querySelector(MENU_ROW))?.focus();
}

apply();
on(EVENTS.settings, apply);
inEachDocument(doc => doc.addEventListener('contextmenu', rightClicked, { capture: true }));
