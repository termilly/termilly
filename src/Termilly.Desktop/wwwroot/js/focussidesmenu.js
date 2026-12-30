// @ts-check
// The menus of what stands beside a chat in Focus: an item's (how it shows, up, down, to the other side, Hide) and a
// side's Add, with a tick on what shows. js/focussidelayout.js keeps what they change: for the terminal given, as in Focus
// each has its own.

import { ICONS } from './ui.js';
import { SEPARATOR, showMenu, showStayingMenu } from './popups.js';
import { notepadPages } from './notepad.js';
import { pageShown } from './focussidesmore.js';
import { AUTO_COMPACT } from './agenticbarrules.js';
import { chatSides, setChatSides, resetChatSides, sidesChanged } from './focussidelayout.js';
import { CHAT_SIDE, SIDE_ITEM, SIDE_ITEMS, SIDE_NAME, ACTIVITY_PARTS, FORM, FORMS, PARTS, isPartOn, sideOf, formOf, offOf, withHidden, withPlaced, withForm, withPart, withStep } from './focussiderules.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./focussiderules.js').Side} Side */
/** Whether an item has something to say in the chat the menu is over. @typedef {(id: string) => boolean} Shows */

const HIDE = 'Hide';
const SIDE_LABEL = Object.freeze({ [CHAT_SIDE.left]: 'Left', [CHAT_SIDE.right]: 'Right' });

/** What an item shows: one of its looks, or for the Notepad one of its pages. @param {string} id @param {Tab} [tab] @returns {MenuEntry[]} */
function lookEntries(id, tab) {
  const sides = chatSides(tab), now = formOf(sides, id);
  if (id === SIDE_ITEM.notepad) {
    const shown = pageShown(sides.page)?.id;
    return notepadPages().map(page => ({ label: page.name, picked: page.id === shown, action: () => setChatSides({ ...chatSides(tab), page: page.id }, tab) }));
  }
  return (FORMS[id] ?? []).map(([form, label]) => ({ label, picked: form === now, action: () => setChatSides(withForm(chatSides(tab), id, form), tab) }));
}

/** Whether a part of Activity is all it shows: without it there'd be nothing to bring the others back from. @param {string} part @param {Tab} [tab] */
const isOnlyPart = (part, tab) => ACTIVITY_PARTS.every(id => isPartOn(chatSides(tab), id) === (id === part));

/** What an item can leave out, with a tick on what it shows. @param {string} id @param {Tab} [tab] @returns {MenuEntry[]} */
export const partEntries = (id, tab) => (PARTS[id] ?? []).map(([part, label]) => ({ label, checked: !offOf(chatSides(tab), id).includes(part), disabled: id === SIDE_ITEM.activity ? isOnlyPart(part, tab) : formOf(chatSides(tab), id) === FORM.marks, action: () => setChatSides(withPart(chatSides(tab), id, part), tab) }));

/** The menu of a part of Activity: how it shows, and Hide. @param {string} id @param {Tab} [tab] @returns {MenuEntry[]} */
function sectionEntries(id, tab) {
  const parts = partEntries(id, tab);
  return [
    ...lookEntries(id, tab), SEPARATOR, ...parts, ...(parts.length ? [/** @type {MenuEntry} */ (SEPARATOR)] : []),
    { label: HIDE, icon: ICONS.setAside, disabled: isOnlyPart(id, tab), action: () => setChatSides(withPart(chatSides(tab), SIDE_ITEM.activity, id), tab) },
  ];
}

/** @param {string} label @param {string} icon @param {ChatSides | null} next @param {Tab} [tab] @returns {MenuEntry} */
const moveEntry = (label, icon, next, tab) => ({ label, icon, disabled: !next, action: () => { if (next) setChatSides(next, tab); } });

/** In Agentic, makes an item a small bar (js/agenticbarmenu.js). @typedef {(id: string) => void} MakeSmall */

/** An item's menu. @param {string} id @param {Shows} shows @param {Tab} [tab] @param {MakeSmall} [makeSmall] @returns {MenuEntry[]} */
export function sideItemEntries(id, shows, tab, makeSmall) {
  if (ACTIVITY_PARTS.includes(id)) return sectionEntries(id, tab);
  const sides = chatSides(tab), looks = lookEntries(id, tab), parts = partEntries(id, tab);
  const toRight = sideOf(sides, id) === CHAT_SIDE.left;
  return [
    ...looks, ...(looks.length ? [/** @type {MenuEntry} */ (SEPARATOR)] : []),
    ...parts, ...(parts.length ? [/** @type {MenuEntry} */ (SEPARATOR)] : []),
    moveEntry('Move up', ICONS.chevronUp, withStep(sides, id, true, shows), tab),
    moveEntry('Move down', ICONS.chevronDown, withStep(sides, id, false, shows), tab),
    toRight ? moveEntry('Move to the right', ICONS.chevronRight, withPlaced(sides, id, CHAT_SIDE.right), tab) : moveEntry('Move to the left', ICONS.chevronLeft, withPlaced(sides, id, CHAT_SIDE.left), tab),
    SEPARATOR,
    ...(makeSmall ? [{ label: AUTO_COMPACT, action: () => makeSmall(id) }] : []),
    moveEntry(HIDE, ICONS.setAside, withHidden(sides, id), tab),
  ];
}

/** A side's Add: every item, a tick on what shows; one ticked goes last at that side. @param {Side} side @param {Shows} shows @param {Tab} [tab] @returns {MenuEntry[]} */
export function addEntries(side, shows, tab) {
  const sides = chatSides(tab);
  return [
    ...SIDE_ITEMS.map(id => {
      const at = sideOf(sides, id);
      return { label: SIDE_NAME[id], checked: !!at, hint: !at ? '' : shows(id) ? SIDE_LABEL[at] : 'Nothing now', action: () => setChatSides(at ? withHidden(chatSides(tab), id) : withPlaced(chatSides(tab), id, side), tab) };
    }),
    SEPARATOR,
    { label: 'Reset', icon: ICONS.reset, disabled: !sidesChanged(tab), action: () => resetChatSides(tab) },
  ];
}

/** @param {string} id @param {Shows} shows @param {import('./popups.js').Anchor} at @param {Tab} tab @param {MakeSmall} [makeSmall] */
export const openItemMenu = (id, shows, at, tab, makeSmall) => void showMenu(sideItemEntries(id, shows, tab, makeSmall), at);

/** Stays open while things are ticked. @param {Side} side @param {Shows} shows @param {import('./popups.js').Anchor} at @param {Tab} tab */
export const openAddMenu = (side, shows, at, tab) => showStayingMenu(() => addEntries(side, shows, tab), at);
