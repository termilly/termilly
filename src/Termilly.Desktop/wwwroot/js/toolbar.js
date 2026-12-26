// @ts-check
// The title bar's buttons dock on any edge of the window, in two groups that move on their own: New terminal with the
// two splits, and Notification center to Settings. Dragged by any of its buttons (js/toolbardrag.js) a group follows the
// pointer to the nearest edge and slides along the free room there; a button's right-click opens the toolbar's menu
// (js/toolbarmenu.js). On the top edge they stay in the title bar, either side of the search box: on its right sliding
// between it and the window's buttons, on its left between the app's name and it, and the search box moves over to make room for them
// (app.css). On another edge they get a strip of their own beside the sidebar and the terminals. Groups on the same
// edge share its room and keep out of each other's way (js/barplace.js). What opens from one of them opens away from
// its edge (data-side, read by js/popups.js and js/tooltips.js).

import { state, persist } from './store.js';
import { openToolbarMenu } from './toolbarmenu.js';
import { scheduleFit } from './terminals.js';
import { find, targetOf, isAcross, DOCK_SIDE, BRAND, FITTED_BAR, TITLEBAR_ID } from './dom.js';
import { BESIDE, placeOf, seeded, formerPlace, inOrder, sequenceOf, isApart, TERMINAL_GROUP } from './barplace.js';

/** @typedef {import('./barplace.js').BarPlace} BarPlace */
/** @typedef {import('./store.js').ToolbarState} ToolbarState */
/** @typedef {{ across: boolean, start: number, room: number, natural: number, length: number }} Track */

/**
 * What a button's right-click offers first (js/quickbar.js: pinning it to the Quick bar), or null for nothing. Handed in, as
 * the Quick bar's modules already lead here.
 * @typedef {(button: HTMLElement) => import('./popups.js').MenuEntry | null} ButtonMenu
 */
/** @type {ButtonMenu | null} */
let buttonMenu = null;
/** Says what a button's right-click offers. @param {ButtonMenu} menu */
export const setButtonMenu = menu => { buttonMenu = menu; };

/** A group's class while there's room between it and the one before it: no divider then (titlebar.css). */
const APART = 'apart';
/** The title bar's class when it has no room for the app's name beside a group (app.css). */
const TIGHT = 'tight';
/**
 * The groups besides the rest, by their names in the saved places (store.js toolPlaces) and their ids: New terminal
 * with the two splits, which always move together.
 */
const TERMINAL = TERMINAL_GROUP;
const TOOLS = Object.freeze([[TERMINAL, '#terminal-tools']]);
/**
 * The names its buttons' places were saved under when each moved alone, the one to start from first: an upgraded
 * profile's group starts where they were, not where the rest are.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const FORMER_NAMES = Object.freeze({ [TERMINAL]: Object.freeze(['newTerminal', 'splitRight', 'splitDown']) });

/** The rest's name in the saved order of the groups (store.js toolOrder). */
const REST = 'rest';

/** A group of the title bar's buttons, and where it's kept. */
export class Bar {
  /**
   * @param {HTMLElement} el
   * @param {string | null} tool the group's name in the saved places of groups besides the rest, null for the rest
   */
  constructor(el, tool) {
    this.el = el;
    this.tool = tool;
    /** How far it's moved along its edge from where the layout puts it (px). */
    this.shift = 0;
  }

  /** Its saved place, as kept. */
  get saved() { return this.tool === null ? state.toolbar : state.toolPlaces[this.tool]; }

  /** @param {ToolbarState} to */
  set saved(to) {
    if (this.tool === null) state.toolbar = to;
    else state.toolPlaces = { ...state.toolPlaces, [this.tool]: to };
  }

  /** Its place, with what's missing made the default. */
  get place() { return placeOf(this.saved); }

  /** Its name in the saved order of the groups. */
  get name() { return this.tool ?? REST; }

  /** @param {number} px */
  moveBy(px) {
    this.shift = px;
    this.el.style.transform = px ? `translate${isAcross(this.el.dataset.side ?? DOCK_SIDE.top) ? 'X' : 'Y'}(${px}px)` : '';
  }
}

/** Its places in the title bar: right of the search box, before the divider ahead of the window's buttons... */
const home = find(document, '#titlebar .tb-right');
const homeNext = find(home, ':scope > .separator');
/** ...and left of it, after the app's name (before the workspace's name, shown while the sidebar is closed). */
const leftHome = find(document, '#titlebar .tb-left');
const brand = find(leftHome, BRAND);
/** The strips they dock in on the other edges (index.html), by edge. */
const strips = /** @type {Record<string, HTMLElement>} */ (Object.fromEntries(
  [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.bar-dock'))].map(el => [el.dataset.side, el])));
/** The groups, in the order they sit in when kept in the same spot at the same place. */
export const bars = Object.freeze([
  ...TOOLS.map(([tool, id]) => new Bar(find(document, id), tool)),
  new Bar(find(document, '#main-tools'), null),
]);
/**
 * A place that holds them: where, and on which edge.
 * @typedef {{ el: HTMLElement, side: string }} ToolbarHost
 */
/**
 * Where they live instead of their edges, and the edge that place is on: Minimal's floating dock (js/dock.js) or its
 * strip (js/stripbuttons.js), or null for their own places. The host then moves them; their drags here stand
 * aside. The dock, while shown, comes before the strip.
 * @type {ToolbarHost | null}
 */
let host = null;
/** What the dock and the strip each ask for. */
const hosts = { dock: /** @type {ToolbarHost | null} */ (null), strip: /** @type {ToolbarHost | null} */ (null) };

/**
 * What the groups of the top edge stand in instead of the title bar's two ends (null: those), and the edge their menus
 * open away from: the list of a form the logo opens (js/toolbarform.js), or the title bar at the window's bottom. A group
 * docked on another edge stays there.
 * @typedef {{ el: HTMLElement | null, side: string }} TopHome
 */
/** @type {TopHome | null} */
let topHome = null;

/** The group after all others in the title bar or its form, which never docks elsewhere (js/appmenu.js), or null. @type {HTMLElement | null} */
let lastGroup = null;

/** Whether they have a place of their own, which moves them itself. */
export const isHosted = () => !!host;

/** Whether a form the logo opens has the groups of the top edge. */
export const hasForm = () => !!topHome?.el;

/** Whether a group is in that form's list, or in the bar at the window's bottom. @param {Bar} b */
export const isInForm = b => !!topHome && (topHome.el ? [topHome.el] : [home, leftHome]).some(el => b.el.parentElement === el);

/** The box on the screen now of that form, or of the bar at the window's bottom; null without them. */
export const formBox = () => (topHome ? /** @type {HTMLElement} */ (leftHome.parentElement).getBoundingClientRect() : null);

/** @param {TopHome | null} to null: the title bar's ends again, at the window's top */
export function setTopHome(to) {
  if (topHome?.el === to?.el && topHome?.side === to?.side) return;
  topHome = to;
  if (host) return;
  put();
  slide();
}

/** @param {HTMLElement | null} el null: none any more */
export function setLastGroup(el) {
  if (lastGroup === el) return;
  lastGroup?.remove();
  lastGroup = el;
  if (host) return;
  put();
  slide();
}

/** Groups sharing a spot, in their order there. @param {Bar[]} group in their saved order */
const placed = group => inOrder(group, b => b.place.at);

/** The groups in a form's list: those left of the search box first. @param {Bar[]} group in their saved order */
const placedInForm = group => [BESIDE.left, BESIDE.right].flatMap(beside => placed(group.filter(b => b.place.beside === beside)));

/**
 * Where a group goes in the page for a place: the title bar, either side of the search box, or a strip.
 * @param {BarPlace} p
 */
function parentFor(p) {
  if (p.side !== DOCK_SIDE.top) return strips[p.side];
  if (topHome?.el) return topHome.el;
  return p.beside === BESIDE.left ? leftHome : home;
}

/**
 * The groups in a place, in the order they sit there.
 * @param {Element} parent
 * @returns {Bar[]}
 */
export const barsIn = parent => [...parent.children].flatMap(el => bars.filter(b => b.el === el));

/** The saved order of the groups, made whole. */
export const sequence = () => sequenceOf(state.toolOrder, bars.map(b => b.name));

/** The groups in their saved order, which settles who's first among those kept at the same place. */
const inSequence = () => sequence().flatMap(name => bars.filter(b => b.name === name));

/** What a place's groups go before, or null for its end. @param {HTMLElement} parent */
const endOf = parent => (lastGroup?.parentElement === parent ? lastGroup : parent === home ? homeNext : null);

/** The last group in the title bar or its form, its menu opening the way the others' there do. */
function putLast() {
  if (!lastGroup) return;
  const parent = topHome?.el ?? home;
  lastGroup.dataset.side = topHome?.side ?? DOCK_SIDE.top;
  if (lastGroup.parentElement !== parent) parent.insertBefore(lastGroup, parent === home ? homeNext : null);
}

/**
 * Puts the groups for one spot in it, in their order there; nothing moves that's already right.
 * @param {HTMLElement} parent
 * @param {Bar[]} group
 */
function fill(parent, group) {
  const now = barsIn(parent);
  if (now.length === group.length && now.every((b, i) => b === group[i])) return;
  for (const b of group) b.moveBy(0);
  if (parent === leftHome) brand.after(...group.map(b => b.el));
  else for (const b of group) parent.insertBefore(b.el, endOf(parent));
  scheduleFit();
}

/** Marks the groups that sit away from the one before them, which need no divider. */
function markApart() {
  for (const b of bars) {
    const group = barsIn(/** @type {HTMLElement} */ (b.el.parentElement));
    const before = group[group.indexOf(b) - 1];
    b.el.classList.toggle(APART, !!before && isApart(b.shift, before.shift));
  }
}

/** Into their strips on their edges, or back into the title bar (or into the dock that hosts them). */
export function put() {
  if (host) {
    for (const b of bars) {
      b.el.dataset.side = host.side;
      b.moveBy(0);
    }
    if (barsIn(host.el).length !== bars.length) host.el.append(...bars.map(b => b.el));
    markApart();
    return;
  }
  putLast();
  for (const b of bars) b.el.dataset.side = b.place.side === DOCK_SIDE.top && topHome ? topHome.side : b.place.side;
  for (const parent of new Set(bars.map(b => parentFor(b.place)))) {
    const group = inSequence().filter(b => parentFor(b.place) === parent);
    fill(parent, parent === topHome?.el ? placedInForm(group) : placed(group));
  }
}

/** @param {Bar} b @param {boolean} across */
const naturalOf = (b, across) => {
  const box = b.el.getBoundingClientRect();
  return (across ? box.left : box.top) - b.shift;
};

/**
 * A group's edge's free room: where on it the group can start and how far it can slide from there, where the layout
 * puts it, and its length, along the edge (page pixels). The room is shared by the groups there: each gets all of it,
 * and kept in order of where along they are, none passes another. In the title bar the layout puts them at its end.
 * @param {Bar} bar
 * @returns {Track}
 */
export function track(bar) {
  const across = isAcross(bar.place.side);
  const box = bar.el.getBoundingClientRect();
  const natural = naturalOf(bar, across);
  const length = across ? box.width : box.height;
  const parent = /** @type {HTMLElement} */ (bar.el.parentElement);
  const group = barsIn(parent);
  // The title bar as a bar over the terminals (js/titlebarhover.js) is only as wide as what's in it: nowhere to slide.
  if (document.body.hasAttribute(FITTED_BAR) && (parent === home || parent === leftHome || parent === topHome?.el)) return { across, start: natural, room: 0, natural, length };
  if (parent === home) {
    // No room left of them in a narrow window: they stay where the layout puts them.
    const first = naturalOf(group[0], across);
    const room = first - Math.min(first, home.getBoundingClientRect().left);
    return { across, start: natural - room, room, natural, length };
  }
  if (parent === leftHome) {
    // After the app's name, with the room up to the search box (none in a narrow window) to slide into.
    const last = group[group.length - 1];
    const end = naturalOf(last, across) + last.el.getBoundingClientRect().width;
    return { across, start: natural, room: Math.max(0, leftHome.getBoundingClientRect().right - end), natural, length };
  }
  const used = group.reduce((sum, b) => sum + (across ? b.el.getBoundingClientRect().width : b.el.getBoundingClientRect().height), 0);
  return { across, start: natural, room: Math.max(0, (across ? parent.clientWidth : parent.clientHeight) - used), natural, length };
}

/**
 * Left of the search box in a window too narrow for the app's name too, the name goes (app.css), as it's covered when
 * they're on the right: the groups, the search box and the window's buttons keep their room.
 */
function fitTitle() {
  const bar = /** @type {HTMLElement} */ (leftHome.parentElement);
  bar.classList.remove(TIGHT);
  if (barsIn(leftHome).length && bar.scrollWidth > bar.clientWidth) bar.classList.add(TIGHT);
}

/** Moves each group to where along its edge it's kept, in whole pixels so its icons stay sharp. */
function place() {
  if (host) return;
  for (const b of bars) {
    const t = track(b);
    b.moveBy(Math.round(t.start + b.place.at * t.room - t.natural));
  }
  markApart();
}

/** Room for the app's name or not, then where along their edges. */
export function slide() {
  fitTitle();
  place();
}

/**
 * A right-click on a group: the toolbar's menu, with pinning first when it's on a button.
 * @param {MouseEvent} e
 */
function buttonContextMenu(e) {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('.tool'));
  openToolbarMenu(e, button ? buttonMenu?.(button) : null);
}

/** What in the title bar has a menu or a use of its own. */
const OWN_MENU = 'button, [role="button"], .searchbox';
// Beside the groups, the bars they sit in have it too.
find(document, `#${TITLEBAR_ID}`).addEventListener('contextmenu', e => { if (!targetOf(e).closest(OWN_MENU)) openToolbarMenu(e); });
for (const strip of Object.values(strips)) strip.addEventListener('contextmenu', e => openToolbarMenu(e));

/**
 * Lets a group's buttons show their right-click menu, and keeps the keyboard where it is as they're pressed.
 * @param {Bar} bar
 */
function wire(bar) {
  // Out of the title bar its buttons still mustn't take the keyboard focus from the terminal.
  bar.el.addEventListener('mousedown', e => {
    if (targetOf(e).closest('button')) e.preventDefault();
  });

  bar.el.addEventListener('contextmenu', buttonContextMenu);
}

for (const b of bars) wire(b);

// The room on their edges changes with the window, the sidebar and the title bar's other parts.
// The app's name is let go or brought back a frame later: the title bar changing size while it's measured would make the
// observer report again before it's done.
const resized = new ResizeObserver(() => {
  place();
  requestAnimationFrame(slide);
});
for (const el of [home, leftHome, ...bars.map(b => b.el), ...Object.values(strips)]) resized.observe(el);

/**
 * Hands them to a place of their own (Minimal's dock), on the given edge, or back to their edges with null.
 * @param {ToolbarHost | null} to
 */
export function setToolbarHost(to) {
  hosts.dock = to;
  rehost();
}

/**
 * Hands them to Minimal's strip, or back with null; the dock, while it's shown, keeps them.
 * @param {ToolbarHost | null} to
 */
export function setStripHost(to) {
  hosts.strip = to;
  rehost();
}

function rehost() {
  host = hosts.dock ?? hosts.strip;
  put();
  if (!host) slide();
}

/**
 * Puts them where they were left (main.js, once the saved state is in). A group with no place of its own yet (settings
 * from before it could move alone) starts where its buttons were when they moved alone, or else where the rest are, and
 * that's saved as its own.
 */
export function initToolbar() {
  const unplaced = bars.filter(b => b.tool !== null && !b.saved?.side);
  for (const b of unplaced) {
    b.saved = seeded(b.saved, formerPlace(state.toolPlaces, FORMER_NAMES[b.name] ?? []) ?? state.toolbar);
  }
  state.toolOrder = sequence();
  put();
  slide();
  if (unplaced.length) persist();
}
