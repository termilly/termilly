// @ts-check
// The menus of what stands beside a chat in Focus: an item's (how it shows, up, down, to the other side, Hide) and a
// side's Add, with a tick on what shows. js/focussidelayout.js keeps what they change.

import { ICONS } from './ui.js';
import { SEPARATOR, showMenu, showStayingMenu } from './popups.js';
import { notepadPages } from './notepad.js';
import { pageShown } from './focussidesmore.js';
import { chatSides, setChatSides, resetChatSides, sidesChanged } from './focussidelayout.js';
import { CHAT_SIDE, SIDE_ITEM, SIDE_ITEMS, SIDE_NAME, ACTIVITY_PARTS, FORM, FORMS, PARTS, isPartOn, sideOf, formOf, offOf, withHidden, withPlaced, withForm, withPart, withStep } from './focussiderules.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./focussiderules.js').Side} Side */
/** Whether an item has something to say in the chat the menu is over. @typedef {(id: string) => boolean} Shows */

export const MAKE_SMALL = 'Make it a small bar';
const HIDE = 'Hide';
const SIDE_LABEL = Object.freeze({ [CHAT_SIDE.left]: 'Left', [CHAT_SIDE.right]: 'Right' });

/** What an item shows: one of its looks, or for the Notepad one of its pages. @param {string} id @returns {MenuEntry[]} */
function lookEntries(id) {
  const now = formOf(chatSides(), id);
  if (id === SIDE_ITEM.notepad) {
    const shown = pageShown(chatSides().page)?.id;
    return notepadPages().map(page => ({ label: page.name, picked: page.id === shown, action: () => setChatSides({ ...chatSides(), page: page.id }) }));
  }
  return (FORMS[id] ?? []).map(([form, label]) => ({ label, picked: form === now, action: () => setChatSides(withForm(chatSides(), id, form)) }));
}

/** Whether a part of Activity is all it shows: without it there'd be nothing to bring the others back from. @param {string} part */
const isOnlyPart = part => ACTIVITY_PARTS.every(id => isPartOn(chatSides(), id) === (id === part));

/** What an item can leave out, with a tick on what it shows. @param {string} id @returns {MenuEntry[]} */
export const partEntries = id => (PARTS[id] ?? []).map(([part, label]) => ({ label, checked: !offOf(chatSides(), id).includes(part), disabled: id === SIDE_ITEM.activity ? isOnlyPart(part) : formOf(chatSides(), id) === FORM.marks, action: () => setChatSides(withPart(chatSides(), id, part)) }));

/** The menu of a part of Activity: how it shows, and Hide. @param {string} id @returns {MenuEntry[]} */
function sectionEntries(id) {
  const parts = partEntries(id);
  return [
    ...lookEntries(id), SEPARATOR, ...parts, ...(parts.length ? [/** @type {MenuEntry} */ (SEPARATOR)] : []),
    { label: HIDE, icon: ICONS.setAside, disabled: isOnlyPart(id), action: () => setChatSides(withPart(chatSides(), SIDE_ITEM.activity, id)) },
  ];
}

/** @param {string} label @param {string} icon @param {ChatSides | null} next @returns {MenuEntry} */
const moveEntry = (label, icon, next) => ({ label, icon, disabled: !next, action: () => { if (next) setChatSides(next); } });

/** In Agentic, makes an item a small bar (js/agenticbarmenu.js). @typedef {(id: string) => void} MakeSmall */

/** An item's menu. @param {string} id @param {Shows} shows @param {MakeSmall} [makeSmall] @returns {MenuEntry[]} */
export function sideItemEntries(id, shows, makeSmall) {
  if (ACTIVITY_PARTS.includes(id)) return sectionEntries(id);
  const sides = chatSides(), looks = lookEntries(id), parts = partEntries(id);
  const toRight = sideOf(sides, id) === CHAT_SIDE.left;
  return [
    ...looks, ...(looks.length ? [/** @type {MenuEntry} */ (SEPARATOR)] : []),
    ...parts, ...(parts.length ? [/** @type {MenuEntry} */ (SEPARATOR)] : []),
    moveEntry('Move up', ICONS.chevronUp, withStep(sides, id, true, shows)),
    moveEntry('Move down', ICONS.chevronDown, withStep(sides, id, false, shows)),
    toRight ? moveEntry('Move to the right', ICONS.chevronRight, withPlaced(sides, id, CHAT_SIDE.right)) : moveEntry('Move to the left', ICONS.chevronLeft, withPlaced(sides, id, CHAT_SIDE.left)),
    SEPARATOR,
    ...(makeSmall ? [{ label: MAKE_SMALL, action: () => makeSmall(id) }] : []),
    moveEntry(HIDE, ICONS.setAside, withHidden(sides, id)),
  ];
}

/** A side's Add: every item, a tick on what shows; one ticked goes last at that side. @param {Side} side @param {Shows} shows @returns {MenuEntry[]} */
export function addEntries(side, shows) {
  const sides = chatSides();
  return [
    ...SIDE_ITEMS.map(id => {
      const at = sideOf(sides, id);
      return { label: SIDE_NAME[id], checked: !!at, hint: !at ? '' : shows(id) ? SIDE_LABEL[at] : 'Nothing now', action: () => setChatSides(at ? withHidden(chatSides(), id) : withPlaced(chatSides(), id, side)) };
    }),
    SEPARATOR,
    { label: 'Reset', icon: ICONS.reset, disabled: !sidesChanged(), action: resetChatSides },
  ];
}

/** @param {string} id @param {Shows} shows @param {import('./popups.js').Anchor} at @param {MakeSmall} [makeSmall] */
export const openItemMenu = (id, shows, at, makeSmall) => void showMenu(sideItemEntries(id, shows, makeSmall), at);

/** Stays open while things are ticked. @param {Side} side @param {Shows} shows @param {import('./popups.js').Anchor} at */
export const openAddMenu = (side, shows, at) => showStayingMenu(() => addEntries(side, shows), at);
