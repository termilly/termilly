// @ts-check
// The menus of the workspaces' bar and the small bars in Agentic (js/agenticbar.js): +, a small bar's, how and where the
// bar shows, which workspaces it lists, and where the message box is.

import { state } from './store.js';
import { escapeHtml, cssColor, ICONS } from './ui.js';
import { SEPARATOR, showMenu, showStayingMenu } from './popups.js';
import { openNewWorkspace } from './newworkspace.js';
import { chatSides, setChatSides } from './focussidelayout.js';
import { SIDE_ITEM, SIDE_ITEMS, SIDE_NAME, sideOf } from './focussiderules.js';
import { agenticBar, setAgenticBar } from './agenticbarstate.js';
import { isSidebarAway, keepSidebar, canKeepSidebar } from './agenticaway.js';
import { partEntries } from './focussidesmenu.js';
import { NOTHING } from './agenticbarhtml.js';
import { PLACE, LOOK, ALIGN, SPACES, SPACES_NAME, AUTO_COMPACT, besideBars, smallBars, withItem, withoutItem, withItemMoved, keptOpen, placedAt, placeNow, DOCK, dockOf, withDock } from './agenticbarrules.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./popups.js').Anchor} Anchor */
/** On which side a menu opens, and whether over what's open out of a small bar, which then stays. @typedef {Parameters<typeof showMenu>[2]} Opens */

const LOOK_NAME = Object.freeze({ [LOOK.list]: 'List', [LOOK.row]: 'Row', [LOOK.cards]: 'Cards', [LOOK.icons]: 'Icons' });
const PLACE_NAME = Object.freeze({ [PLACE.bottom]: 'Over the message box', [PLACE.top]: 'Over the chat', [PLACE.left]: 'Left of the chat', [PLACE.right]: 'Right of the chat', [PLACE.free]: 'Anywhere' });
const ALIGN_NAME = Object.freeze({ [ALIGN.left]: 'Left', [ALIGN.center]: 'Center', [ALIGN.right]: 'Right' });
/** Where the box is in the button's icon, from its left. */
const ALIGN_AT = Object.freeze({ [ALIGN.left]: 3, [ALIGN.center]: 5, [ALIGN.right]: 7 });
const REMOVE = 'Remove';
const NEEDS_ROOM = 'Not enough room beside the chat';

/** @param {string} align */
export const alignIcon = align => `<svg viewBox="0 0 16 16"><path d="M1.5 3.5h13v9h-13z"/><path d="M${ALIGN_AT[/** @type {keyof typeof ALIGN_AT} */ (align)]} 9h6v2h-6z" fill="currentColor" stroke="none"/></svg>`;

/** An item no longer a small bar: with no room beside the chat it's one because it stands there, so there it's taken off too. Focus keeps it. @param {string} id */
function takeOff(id) {
  const bar = agenticBar(), sides = chatSides();
  setAgenticBar(withoutItem(bar, sides, id, !smallBars(bar, sides, true).includes(id)));
}

/** An item kept open beside the chat, no longer a small bar. @param {string} id */
export function keepBeside(id) {
  setAgenticBar(withoutItem(agenticBar(), chatSides(), id));
  const sides = chatSides(), kept = keptOpen(sides, id);
  if (kept !== sides) setChatSides(kept);
}

/** @param {string} id */
export const makeSmall = id => setAgenticBar(withItem(agenticBar(), chatSides(), id));

/** A small bar put somewhere else. @param {string} id @param {string} to one of DOCK @param {{ x: number, y: number }} [spot] where it floats */
export const dockSmall = (id, to, spot) => setAgenticBar(withDock(agenticBar(), chatSides(), id, to, spot));

/** Minimal has no sidebar to show. @returns {MenuEntry[]} */
const sidebarEntries = () => (canKeepSidebar() ? [SEPARATOR, { label: 'Sidebar', checked: !isSidebarAway(), action: () => void keepSidebar(isSidebarAway()) }] : []);

/** +: the workspaces and every item, with a tick on the small bars. @param {boolean} room @returns {MenuEntry[]} */
export function addEntries(room) {
  const bar = agenticBar(), shown = smallBars(bar, chatSides(), room);
  return [
    { label: SPACES_NAME, checked: !bar.gone, action: () => setAgenticBar({ gone: !agenticBar().gone }) },
    SEPARATOR,
    ...SIDE_ITEMS.map(id => ({ label: SIDE_NAME[id], checked: shown.includes(id), hint: room && !shown.includes(id) && sideOf(besideBars(bar, chatSides()), id) ? 'Beside the chat' : '', action: () => (smallBars(agenticBar(), chatSides(), room).includes(id) ? takeOff(id) : makeSmall(id)) })),
    ...sidebarEntries(),
  ];
}

/** How the bar shows, and where. @param {boolean} room @returns {MenuEntry[]} */
export function lookEntries(room) {
  const bar = agenticBar(), place = placeNow(bar, room);
  return [
    ...Object.values(LOOK).map(look => ({ label: LOOK_NAME[look], picked: bar.look === look, action: () => setAgenticBar({ look, width: undefined, height: undefined }) })),
    SEPARATOR,
    ...Object.values(PLACE).map(to => {
      const off = !room && (to === PLACE.left || to === PLACE.right);
      return { label: PLACE_NAME[to], picked: place === to, disabled: off, title: off ? NEEDS_ROOM : '', action: () => setAgenticBar(placedAt(agenticBar(), { place: to })) };
    }),
    SEPARATOR,
    { label: bar.shut ? 'Keep it open' : AUTO_COMPACT, action: () => setAgenticBar({ shut: !bar.shut }) },
    { label: 'Fit the size', disabled: !(bar.width || bar.height), action: () => setAgenticBar({ width: undefined, height: undefined }) },
    { label: REMOVE, icon: ICONS.setAside, action: () => setAgenticBar({ gone: true }) },
    ...sidebarEntries(),
  ];
}

/** A small bar's menu. @param {string} id @param {boolean} room @param {boolean} [says] whether it has something to say now: beside the chat it wouldn't show without @returns {MenuEntry[]} */
export function smallEntries(id, room, says = true) {
  if (id === SPACES) return lookEntries(room);
  const move = (/** @type {string} */ label, /** @type {string} */ icon, /** @type {number} */ by) => {
    const next = withItemMoved(agenticBar(), chatSides(), id, by);
    return { label, icon, disabled: !next, action: () => { if (next) setAgenticBar(next); } };
  };
  const dock = dockOf(agenticBar(), id);
  return [
    ...(id === SIDE_ITEM.activity ? [...partEntries(id), /** @type {MenuEntry} */ (SEPARATOR)] : []),
    move('Move to the left', ICONS.chevronLeft, -1), move('Move to the right', ICONS.chevronRight, 1), SEPARATOR,
    ...(dock === DOCK.box ? [] : [{ label: 'Move over the message box', icon: ICONS.chevronDown, action: () => dockSmall(id, DOCK.box) }]),
    ...(dock === DOCK.title ? [] : [{ label: 'Move to the title bar', icon: ICONS.titleBar, action: () => dockSmall(id, DOCK.title) }]),
    { label: 'Keep it open beside the chat', icon: ICONS.pin, disabled: !room || !says, title: !room ? NEEDS_ROOM : says ? '' : NOTHING, action: () => keepBeside(id) },
    { label: REMOVE, icon: ICONS.setAside, action: () => takeOff(id) },
  ];
}

/** Which workspaces the bar lists; the one in front always. @returns {MenuEntry[]} */
export function spacesEntries() {
  const { hidden } = agenticBar();
  return [
    ...state.workspaces.map(({ id, name, color }) => {
      const front = id === state.activeId, off = hidden.includes(id);
      return {
        label: name, checked: front || !off, disabled: front, hint: `<span class="ws-swatch" style="background:${escapeHtml(cssColor(color))}"></span>`,
        action: () => { const now = agenticBar().hidden; setAgenticBar({ hidden: now.includes(id) ? now.filter(one => one !== id) : [...now, id] }); },
      };
    }),
    SEPARATOR,
    { label: 'New workspace', icon: ICONS.plus, action: () => openNewWorkspace() },
  ];
}

/** @returns {MenuEntry[]} */
export const alignEntries = () => Object.values(ALIGN).map(align => ({ label: ALIGN_NAME[align], icon: alignIcon(align), picked: agenticBar().align === align, action: () => setAgenticBar({ align }) }));

/** @param {boolean} room @param {Anchor} at @param {Opens} opens */
export const openAdd = (room, at, opens) => showStayingMenu(() => addEntries(room), at, opens);
/** @param {Anchor} at @param {Opens} opens */
export const openSpaces = (at, opens) => showStayingMenu(spacesEntries, at, opens);
/** @param {boolean} room @param {Anchor} at @param {Opens} opens */
export const openLook = (room, at, opens) => void showMenu(lookEntries(room), at, opens);
/** @param {string} id @param {boolean} room @param {boolean} says @param {Anchor} at @param {Opens} opens */
export const openSmall = (id, room, says, at, opens) => void showMenu(smallEntries(id, room, says), at, opens);
/** @param {Anchor} at */
export const openAlign = at => void showMenu(alignEntries(), at);
