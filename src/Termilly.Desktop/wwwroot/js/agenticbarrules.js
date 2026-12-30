// @ts-check
// The workspaces' bar and the small bars in Agentic (research/mockups/agentic-one-group), rules only: where the bar is,
// which items are small bars, where a dragged bar lands, and how far the chat moves to a side. js/agenticbar.js draws them.

import { SIDE_ITEM, SIDE_ITEMS, ACTIVITY_PARTS, CHAT_SIDE, FORM, sideOf, formOf, withForm, withHidden, withPlaced } from './focussiderules.js';

/** Where the workspaces' bar is: over the message box, over the chat, at a side of it, or anywhere. */
export const PLACE = Object.freeze({ bottom: 'bottom', top: 'top', left: CHAT_SIDE.left, right: CHAT_SIDE.right, free: 'free' });
/** How it shows the workspaces. */
export const LOOK = Object.freeze({ list: 'list', row: 'row', cards: 'cards', icons: 'icons' });
/** Where the chat and its message box are. */
export const ALIGN = Object.freeze({ left: 'left', center: 'center', right: 'right' });
/** Where a small bar of an item is: over the message box, docked in the chat's title bar, or floating over the chat. */
export const DOCK = Object.freeze({ box: 'box', title: 'title', free: 'free' });
/** The small bar of the workspaces, among the items'. */
export const SPACES = 'spaces';
export const SPACES_NAME = 'Workspaces';
/** What makes the workspaces' bar, or an item beside the chat, a small bar. */
export const AUTO_COMPACT = 'Auto compact';

/** The small bars until the user picks others; one that already stands beside the chat stays there. */
const FIRST_BARS = Object.freeze(/** @type {string[]} */ ([SIDE_ITEM.activity, SIDE_ITEM.changes, SIDE_ITEM.todo, SIDE_ITEM.notepad]));

/** This near the window's edge or the chat's top, a dragged bar lands there. */
const SIDE_BAND_PX = 72;
const TOP_BAND_PX = 40;
/** This far over or under the items at a side is still theirs. */
const NEAR_ITEMS_PX = 48;
/** A floating bar keeps this much from the window's edges, and is at least this big. */
export const FREE_EDGE_PX = 6;
export const LEAST = Object.freeze({ width: 120, height: 40 });
/** What the chat keeps to the window's edge at a side with nothing beside it (the feed's padding and its scrollbar), and with something there (css/focuschat.css). */
const CHAT_EDGE_PX = 23;
const SIDE_ROOM_PX = 230;

/** @typedef {import('./dom.js').Box} Box */
/** @typedef {{ place: string, under?: boolean, x?: number, y?: number }} Landing */
/** @typedef {{ x: number, y: number }} Spot */

/** @template {string} T @param {Readonly<Record<string, T>>} values @param {unknown} value @param {T} fallback @returns {T} */
const oneOf = (values, value, fallback) => Object.values(values).find(one => one === value) ?? fallback;
/** @param {unknown} value */
const size = value => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
/** @param {unknown} list @returns {string[]} */
const texts = list => (Array.isArray(list) ? [...new Set(list.filter(one => typeof one === 'string'))] : []);
/** @param {unknown} list @returns {string[]} */
const itemsOf = list => texts(list).filter(id => SIDE_ITEMS.some(item => item === id));

/** @param {unknown} saved @returns {Record<string, Spot>} */
function spotsFrom(saved) {
  if (!saved || typeof saved !== 'object') return {};
  return Object.fromEntries(itemsOf(Object.keys(saved)).flatMap(id => {
    const { x, y } = /** @type {Record<string, Partial<Spot> | null>} */ (saved)[id] ?? {};
    return size(x) === undefined || size(y) === undefined ? [] : [[id, /** @type {Spot} */ ({ x, y })]];
  }));
}

/** The bar as saved, whole: what's missing or unknown is as at first. @param {Partial<AgenticBar> | null | undefined} saved @returns {AgenticBar} */
export function barFrom(saved) {
  const s = saved ?? {};
  return {
    place: oneOf(PLACE, s.place, PLACE.bottom), look: oneOf(LOOK, s.look, LOOK.row), align: oneOf(ALIGN, s.align, ALIGN.center),
    shut: s.shut !== false, gone: s.gone === true, under: s.under === true, sidebar: s.sidebar === true,
    x: size(s.x), y: size(s.y), width: size(s.width), height: size(s.height),
    items: Array.isArray(s.items) ? itemsOf(s.items) : undefined, titled: itemsOf(s.titled), spots: spotsFrom(s.spots), off: texts(s.off), hidden: texts(s.hidden),
  };
}

/** The items the user has as small bars. @param {AgenticBar} bar @param {ChatSides} sides */
const pickedItems = (bar, sides) => bar.items ?? FIRST_BARS.filter(id => !sideOf(sides, id));

/** The sides of a chat in Agentic: without what's a small bar or taken off there. Focus has them all. @param {AgenticBar} bar @param {ChatSides} sides @returns {ChatSides} */
export const besideBars = (bar, sides) => [...(bar.items ?? []), ...bar.off].reduce((left, id) => withHidden(left, id), sides);

/** The small bars: the user's, and what stands beside the chat while there's no room for it. @param {AgenticBar} bar @param {ChatSides} sides @param {boolean} room */
export function smallBars(bar, sides, room) {
  const own = pickedItems(bar, sides);
  return room ? own : [...own, ...[...sides.left, ...sides.right].filter(id => !own.includes(id) && !bar.off.includes(id))];
}

/** An item as a small bar, last of them. @param {AgenticBar} bar @param {ChatSides} sides @param {string} id @returns {AgenticBar} */
export const withItem = (bar, sides, id) => ({ ...bar, items: [...pickedItems(bar, sides).filter(one => one !== id), id], off: bar.off.filter(one => one !== id) });
/** An item no longer a small bar, and with `off` not beside the chat in Agentic either. @param {AgenticBar} bar @param {ChatSides} sides @param {string} id @param {boolean} [off] @returns {AgenticBar} */
export const withoutItem = (bar, sides, id, off = false) => ({ ...bar, items: pickedItems(bar, sides).filter(one => one !== id), off: [...bar.off.filter(one => one !== id), ...(off ? [id] : [])] });

/** Where a small bar is, one of DOCK. @param {AgenticBar} bar @param {string} id */
export const dockOf = (bar, id) => (bar.titled.includes(id) ? DOCK.title : bar.spots[id] ? DOCK.free : DOCK.box);

/** A small bar put over the message box, in the chat's title bar, or at a spot over the chat. @param {AgenticBar} bar @param {ChatSides} sides @param {string} id @param {string} to one of DOCK @param {Spot} [spot] where, for one that floats @returns {AgenticBar} */
export function withDock(bar, sides, id, to, spot) {
  if (dockOf(bar, id) === to && to !== DOCK.free) return bar;
  const small = pickedItems(bar, sides).includes(id) ? bar : withItem(bar, sides, id), spots = Object.fromEntries(Object.entries(bar.spots).filter(([one]) => one !== id));
  return { ...small, titled: [...bar.titled.filter(one => one !== id), ...(to === DOCK.title ? [id] : [])], spots: to === DOCK.free && spot ? { ...spots, [id]: spot } : spots };
}

/** A small bar one earlier or later among those where it is; null at the end, and for one that floats. @param {AgenticBar} bar @param {ChatSides} sides @param {string} id @param {number} by @returns {AgenticBar | null} */
export function withItemMoved(bar, sides, id, by) {
  const dock = dockOf(bar, id);
  if (dock === DOCK.free) return null;
  const items = [...pickedItems(bar, sides)], here = items.filter(one => dockOf(bar, one) === dock), at = items.indexOf(id), to = items.indexOf(here[here.indexOf(id) + by]);
  if (at < 0 || to < 0) return null;
  [items[at], items[to]] = [items[to], items[at]];
  return { ...bar, items };
}

/** The sides with an item, and what it's made of, in other forms. @param {ChatSides} sides @param {string} id @param {Readonly<Record<string, string>>} forms by the form it has */
const shownAs = (sides, id, forms) => (id === SIDE_ITEM.activity ? ACTIVITY_PARTS : [id]).reduce((now, one) => {
  const form = forms[formOf(now, one)];
  return form ? withForm(now, one, form) : now;
}, sides);

/** The sides with an item kept open beside the chat: where it was, else at the right, and with every terminal its small bar listed. @param {ChatSides} sides @param {string} id */
export function keptOpen(sides, id) {
  const whole = shownAs(sides, id, { [FORM.going]: FORM.all });
  return sideOf(whole, id) ? whole : withPlaced(whole, id, CHAT_SIDE.right);
}

/** Where the bar shows: a side needs room beside the chat, without it the bar is over the message box. @param {AgenticBar} bar @param {boolean} room */
export const placeNow = ({ place }, room) => (!room && (place === PLACE.left || place === PLACE.right) ? PLACE.bottom : place);

/** The bar somewhere else, as big as what it holds there. @param {AgenticBar} bar @param {Landing} to @returns {AgenticBar} */
export function placedAt(bar, { place, under = bar.under, x, y }) {
  const same = place === bar.place;
  return { ...bar, place: oneOf(PLACE, place, PLACE.bottom), under, x, y, gone: false, width: same ? bar.width : undefined, height: same ? bar.height : undefined };
}

/** @param {number} n @param {number} low @param {number} high */
export const between = (n, low, high) => Math.round(Math.max(low, Math.min(n, Math.max(low, high))));

/** A floating bar's place kept in the window. @param {{ x: number, y: number }} at @param {{ width: number, height: number }} bar @param {{ width: number, height: number }} view */
export const keptIn = (at, bar, view) => ({ x: between(at.x, FREE_EDGE_PX, view.width - bar.width - FREE_EDGE_PX), y: between(at.y, FREE_EDGE_PX, view.height - bar.height - FREE_EDGE_PX) });

/** @param {Box | null | undefined} box @param {number} x @param {number} y */
const isOn = (box, x, y) => !!box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

/** Whether a point is level with a side's items, from them out to the window's edge. @param {Box | null} items @param {number} y @param {boolean} out not on the chat's side of them */
const isBy = (items, y, out) => !!items && out && y >= items.top - NEAR_ITEMS_PX && y <= items.bottom + NEAR_ITEMS_PX;

/**
 * Where a bar let go here lands: on the message box, over it; at the window's edge or by the items there, at that side;
 * at the top of the chat, over the chat; anywhere else it floats.
 * @param {{ x: number, y: number }} pointer
 * @param {{ view: Box, box: Box, chat: { left: number, right: number }, left: Box | null, right: Box | null, room: boolean }} area left and right: the items there
 * @returns {Landing}
 */
export function landingAt({ x, y }, { view, box, chat, left, right, room }) {
  if (isOn(box, x, y)) return { place: PLACE.bottom };
  const side = !room ? null : x < view.left + SIDE_BAND_PX || isBy(left, y, x <= (left?.right ?? 0)) ? PLACE.left : x > view.right - SIDE_BAND_PX || isBy(right, y, x >= (right?.left ?? 0)) ? PLACE.right : null;
  if (side) {
    const items = side === PLACE.left ? left : right;
    return { place: side, under: !!items && y > (items.top + items.bottom) / 2 };
  }
  if (y < view.top + TOP_BAND_PX && x >= chat.left && x <= chat.right) return { place: PLACE.top };
  return { place: PLACE.free };
}

/** Where a small bar let go here goes: into the title bar, over the message box, or else it floats there. @param {{ x: number, y: number }} pointer @param {{ title: Box | null, box: Box }} area */
export const smallLandingAt = ({ x, y }, { title, box }) => (isOn(title, x, y) ? DOCK.title : isOn(box, x, y) ? DOCK.box : DOCK.free);

/**
 * How far the chat moves from the middle, in pixels: to the window's edge, or to what stands beside it there.
 * @param {string} align
 * @param {{ width: number, chat: number, left: boolean, right: boolean }} room the workspace's width, the chat's, and whether something stands at each side
 */
export function shiftOf(align, { width, chat, left, right }) {
  if (align === ALIGN.center) return 0;
  const kept = (align === ALIGN.left ? left : right) ? SIDE_ROOM_PX : CHAT_EDGE_PX, free = Math.max(0, Math.floor((width - chat) / 2) - kept);
  return align === ALIGN.left ? -free : free;
}

/** The workspaces the bar lists: all but those taken off it, and always the one in front. @template {{ id: string }} T @param {AgenticBar} bar @param {T[]} workspaces @param {string | null} front */
export const listed = (bar, workspaces, front) => workspaces.filter(ws => ws.id === front || !bar.hidden.includes(ws.id));

/** What an item opens as from its small bar: a list, not the marks of the narrow room at the window's edge, and every terminal, as many as its count says. @type {Readonly<Record<string, string>>} */
const PEEK_FORM = Object.freeze({ [FORM.marks]: FORM.jobs, [FORM.going]: FORM.all });

/** The sides as an item opened from its small bar reads them. @param {ChatSides} sides @param {string} id @returns {ChatSides} */
export const peekSides = (sides, id) => shownAs(sides, id, PEEK_FORM);
