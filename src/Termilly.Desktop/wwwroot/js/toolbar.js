// @ts-check
// The title bar's buttons dock on any edge of the window, in two groups that move on their own: New terminal with the
// two splits, and Notification center to Settings. Dragged by any of its buttons (past a few pixels, so a click stays
// a click) a group follows the pointer to the nearest edge and slides along the free room there; a button's
// right-click opens the toolbar's menu (js/toolbarmenu.js). On the top edge they stay in the title bar, either side of the search box: on its right sliding between it and
// the window's buttons, on its left between the app's name and it, and the search box moves over to make room for them
// (app.css). On another edge they get a strip of their own beside the sidebar and the terminals. Groups on the same
// edge share its room and keep out of each other's way (js/barplace.js). What opens from one of them opens away from
// its edge (data-side, read by js/popups.js and js/tooltips.js).

import { state, persist } from './store.js';
import { closeAll } from './popups.js';
import { openToolbarMenu } from './toolbarmenu.js';
import { scheduleFit } from './terminals.js';
import { holdTitleBar, TITLEBAR_HOLD } from './titlebarhold.js';
import { find, targetOf, isAcross, nearestEdge, edgeAt, swallowNextClick, DOCK_BAND_PX, DOCK_SIDE, BRAND, FITTED_BAR, TITLEBAR_ID } from './dom.js';
import { BESIDE, fraction, placeOf, seeded, formerPlace, sameSpot, inOrder, passing, sequenceOf,
  besideIn, lastIn, pastAt, isApart, TERMINAL_GROUP } from './barplace.js';

/** @typedef {import('./barplace.js').BarPlace} BarPlace */
/** @typedef {import('./store.js').ToolbarState} ToolbarState */
/** @typedef {{ across: boolean, start: number, room: number, natural: number, length: number }} Track */
/**
 * A group's drag: the button it's held by, where in the group that is (a fraction of its length; null from a form,
 * where the group has no box of its own), and the group's place and the groups' order as it began.
 * @typedef {{ button: HTMLElement, grab: number | null, saved: ToolbarState, order: string[] }} Drag
 */

/** How far the pointer goes with a button held before it drags the group instead of clicking the button (px). */
const DRAG_START_PX = 5;
/**
 * Somewhere else a dragged button can be dropped, apart from its group (js/quickbardrag.js: the Quick bar).
 * over says whether the pointer is on it now, and shows where it would go; while it is, the group stays where it was.
 * @typedef {{ over: (button: HTMLElement, x: number, y: number) => boolean, drop: (button: HTMLElement, x: number, y: number) => void, leave: () => void }} ButtonDrop
 */
/** @type {ButtonDrop | null} */
let buttonDrop = null;
/** Lets a dragged button be dropped somewhere of its own. @param {ButtonDrop} drop */
export const setButtonDrop = drop => { buttonDrop = drop; };

/**
 * What a button's right-click offers first (js/quickbar.js: pinning it to the Quick bar), or null for nothing. Handed in, as
 * the Quick bar's modules already lead here.
 * @typedef {(button: HTMLElement) => import('./popups.js').MenuEntry | null} ButtonMenu
 */
/** @type {ButtonMenu | null} */
let buttonMenu = null;
/** Says what a button's right-click offers. @param {ButtonMenu} menu */
export const setButtonMenu = menu => { buttonMenu = menu; };

/** The body's class while a group is dragged, and the dragged group's (app.css). */
const MOVING = 'moving-bar';
const DRAGGED = 'moving';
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
class Bar {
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
const search = find(document, '#search-button');
/** The strips they dock in on the other edges (index.html), by edge. */
const strips = /** @type {Record<string, HTMLElement>} */ (Object.fromEntries(
  [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.bar-dock'))].map(el => [el.dataset.side, el])));
/** The groups, in the order they sit in when kept in the same spot at the same place. */
const bars = Object.freeze([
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
 * What the groups of the top edge stand in instead of the title bar's two ends, and the edge their menus open away from:
 * the list of a form the logo opens (js/toolbarform.js). A group docked on another edge stays there.
 * @type {ToolbarHost | null}
 */
let topHome = null;

/** @param {ToolbarHost | null} to null: the title bar's ends again */
export function setTopHome(to) {
  if (topHome?.el === to?.el && topHome?.side === to?.side) return;
  topHome = to;
  if (host) return;
  put();
  slide();
}

/** Where along its edge a group comes; in a form's list, those left of the search box first. @param {Bar} b */
const orderOf = b => (topHome && b.place.side === DOCK_SIDE.top && b.place.beside === BESIDE.left ? b.place.at - 1 : b.place.at);

/**
 * Where a group goes in the page for a place: the title bar, either side of the search box, or a strip.
 * @param {BarPlace} p
 */
function parentFor(p) {
  if (p.side !== DOCK_SIDE.top) return strips[p.side];
  if (topHome) return topHome.el;
  return p.beside === BESIDE.left ? leftHome : home;
}

/**
 * The groups in a place, in the order they sit there.
 * @param {Element} parent
 * @returns {Bar[]}
 */
const barsIn = parent => [...parent.children].flatMap(el => bars.filter(b => b.el === el));

/** The saved order of the groups, made whole. */
const sequence = () => sequenceOf(state.toolOrder, bars.map(b => b.name));

/** The groups in their saved order, which settles who's first among those kept at the same place. */
const inSequence = () => sequence().flatMap(name => bars.filter(b => b.name === name));

/**
 * Puts the groups for one spot in it, in their order there; nothing moves that's already right.
 * @param {HTMLElement} parent
 * @param {Bar[]} group
 */
function fill(parent, group) {
  const now = barsIn(parent);
  if (now.length === group.length && now.every((b, i) => b === group[i])) return;
  for (const b of group) b.moveBy(0);
  if (parent === home) for (const b of group) home.insertBefore(b.el, homeNext);
  else if (parent === leftHome) brand.after(...group.map(b => b.el));
  else parent.append(...group.map(b => b.el));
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
function put() {
  if (host) {
    for (const b of bars) {
      b.el.dataset.side = host.side;
      b.moveBy(0);
    }
    if (barsIn(host.el).length !== bars.length) host.el.append(...bars.map(b => b.el));
    markApart();
    return;
  }
  for (const b of bars) b.el.dataset.side = b.place.side === DOCK_SIDE.top && topHome ? topHome.side : b.place.side;
  for (const parent of new Set(bars.map(b => parentFor(b.place)))) {
    fill(parent, inOrder(inSequence().filter(b => parentFor(b.place) === parent), orderOf));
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
function track(bar) {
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
function slide() {
  fitTitle();
  place();
}

/**
 * How far into a group on an edge its button's middle is (px).
 * @param {Bar} bar
 * @param {Track} t
 * @param {HTMLElement} button
 */
function middleOf(bar, t, button) {
  const box = button.getBoundingClientRect();
  return (t.across ? box.left + box.width / 2 : box.top + box.height / 2) - (t.natural + bar.shift);
}

/**
 * How far from the start of its room the pointer puts a group, the grabbed point under it (page pixels), or the
 * grabbed button's middle out of a form. Not held to the room, so past its ends it can pass a group kept at an end,
 * also where there's no room at all.
 * @param {Bar} bar
 * @param {PointerEvent} ev
 * @param {Drag} drag
 */
function offsetFor(bar, ev, { button, grab }) {
  const t = track(bar);
  return (t.across ? ev.clientX : ev.clientY) - (grab === null ? middleOf(bar, t, button) : grab * t.length) - t.start;
}

/** Whether a point is on the form the logo opened, which covers what's under it. @param {number} x @param {number} y */
export function inToolbarForm(x, y) {
  if (!topHome) return false;
  const form = /** @type {HTMLElement} */ (leftHome.parentElement).getBoundingClientRect();
  return x >= form.left && x <= form.right && y >= form.top && y <= form.bottom;
}

/**
 * The edge a dragged group goes to: the nearest. Over the form it's in it stays there, but right at the window's edge,
 * which the panel covers, it docks.
 * @param {Pick<PointerEvent, 'clientX' | 'clientY'>} ev
 */
export function edgeUnder({ clientX, clientY }) {
  const view = { left: 0, top: 0, right: globalThis.innerWidth, bottom: globalThis.innerHeight };
  const stays = inToolbarForm(clientX, clientY) && !edgeAt(view, clientX, clientY, DOCK_BAND_PX);
  return stays ? DOCK_SIDE.top : nearestEdge(clientX, clientY);
}

/**
 * Follows the pointer while a group is dragged: onto the nearest edge, the grabbed point (a fraction of its length,
 * the same button either way round) under the pointer. Passing another group there puts it on the other side of it,
 * and where along is worked out again from there.
 * @param {Bar} bar
 * @param {PointerEvent} ev
 * @param {Drag} drag
 */
function follow(bar, ev, drag) {
  const side = edgeUnder(ev);
  const box = search.getBoundingClientRect();
  const beside = ev.clientX < box.left + box.width / 2 ? BESIDE.left : BESIDE.right;
  const was = bar.place;
  if (topHome && side === DOCK_SIDE.top) {
    // Nowhere to slide in a form's list. Back in the one it was dragged out of, nothing changed.
    if (was.side === side) return;
    if (placeOf(drag.saved).side === side) return backToStart(bar, drag);
    bar.saved = { ...was, side };
    put();
    slide();
    return;
  }
  if (!sameSpot(was, { side, beside, at: was.at })) {
    state.toolOrder = lastIn(sequence(), bar.name);
    bar.saved = { side, beside: side === DOCK_SIDE.top ? beside : was.beside };
    put();
  }
  settle(bar, offsetFor(bar, ev, drag));
  slide();
}

/**
 * A dragged group meeting others on its edge, the pointer putting it `offset` pixels from the start of its room:
 * past one by its length, it goes to its other side and on to the next, and the saved order says so, kept at the same
 * place or not; partway, it stays on its own side pressed against it, so it neither covers it nor jumps back and forth.
 * @param {Bar} bar
 * @param {number} offset
 */
function settle(bar, offset) {
  let px = offset;
  for (;;) {
    const group = barsIn(/** @type {HTMLElement} */ (bar.el.parentElement));
    const i = group.indexOf(bar);
    const room = track(bar).room;
    const ahead = group[i - 1], behind = group[i + 1];
    const other = ahead && px < ahead.place.at * room ? ahead : behind && px > behind.place.at * room ? behind : null;
    if (!other) break;
    const box = other.el.getBoundingClientRect();
    const toEnd = other === behind;
    const otherPx = other.place.at * room;
    px = passing(px, otherPx, isAcross(other.place.side) ? box.width : box.height, toEnd);
    const pressed = px === otherPx;
    // Kept level with it, or past it: either way the saved order says which side of it it's on.
    state.toolOrder = besideIn(sequence(), bar.name, other.name, toEnd !== pressed);
    bar.saved = { ...bar.saved, at: pressed ? other.place.at : pastAt(atOf(bar, px, room), other.place.at, toEnd) };
    put();
    if (pressed) return;
  }
  bar.saved = { ...bar.saved, at: atOf(bar, px, track(bar).room) };
  put();
}

/**
 * Where along its edge a group is kept, from where in its room it is (px); with no room, where it was.
 * @param {Bar} bar
 * @param {number} px
 * @param {number} room
 */
const atOf = (bar, px, room) => (room ? fraction(px / room) : bar.place.at);

/** A dragged group where it was when the drag began, and the groups in the order they had. @param {Bar} bar @param {Drag} drag */
function backToStart(bar, drag) {
  bar.saved = drag.saved;
  state.toolOrder = drag.order;
  put();
  slide();
}

/**
 * A group dragged onto somewhere a button can be dropped (over): back where it was when the drag began, and kept
 * there while the pointer stays; moving off, it follows the pointer again. Returns whether it's held now.
 * @param {Bar} bar
 * @param {Drag} drag
 * @param {boolean} held
 * @param {boolean} over
 */
function holdFor(bar, drag, held, over) {
  if (over && !held) backToStart(bar, drag);
  if (!over && held) buttonDrop?.leave();
  return over;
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
 * Lets a group be dragged by its buttons, and each button show its right-click menu.
 * @param {Bar} bar
 */
function wire(bar) {
  bar.el.addEventListener('pointerdown', e => {
    if (!host && e.button === 0 && targetOf(e).closest('button')) dragGroup(bar, e);
  });

  // Out of the title bar its buttons still mustn't take the keyboard focus from the terminal.
  bar.el.addEventListener('mousedown', e => {
    if (targetOf(e).closest('button')) e.preventDefault();
  });

  bar.el.addEventListener('contextmenu', buttonContextMenu);
}

/**
 * A group held by one of its buttons: past a few pixels it follows the pointer from edge to edge, or the button is
 * dropped somewhere of its own (buttonDrop) while the group waits where it was.
 * @param {Bar} bar
 * @param {PointerEvent} e
 */
function dragGroup(bar, e) {
  const from = { x: e.clientX, y: e.clientY };
  const grabbed = /** @type {HTMLElement} */ (targetOf(e).closest('button'));
  let dropping = false;
  const t = track(bar);
  const grab = t.length ? ((t.across ? e.clientX : e.clientY) - (t.natural + bar.shift)) / t.length : null;
  /** @type {Drag} */
  const drag = { button: grabbed, grab, saved: { ...bar.saved }, order: [...state.toolOrder] };
  const body = document.body;
  /** @param {PointerEvent} ev */
  const move = ev => {
    if (!body.classList.contains(MOVING)) {
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_START_PX) return;
      // Captured by the page, not the group: the group leaves its place in the page as it changes edge.
      body.setPointerCapture(e.pointerId);
      body.classList.add(MOVING);
      holdTitleBar(TITLEBAR_HOLD.drag, true);
      bar.el.classList.add(DRAGGED);
      closeAll();
    }
    dropping = holdFor(bar, drag, dropping, buttonDrop?.over(grabbed, ev.clientX, ev.clientY) ?? false);
    if (!dropping) follow(bar, ev, drag);
  };
  /** @param {PointerEvent} ev */
  const up = ev => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (!body.classList.contains(MOVING)) return;
    // Dropped where it was let go: the last move may have been on the row and the release off it, or the other way round.
    const dropped = ev.type === 'pointerup' && (buttonDrop?.over(grabbed, ev.clientX, ev.clientY) ?? false);
    dropping = holdFor(bar, drag, dropping, dropped);
    if (dropped) buttonDrop?.drop(grabbed, ev.clientX, ev.clientY);
    body.classList.remove(MOVING);
    holdTitleBar(TITLEBAR_HOLD.drag, false);
    bar.el.classList.remove(DRAGGED);
    swallowNextClick();
    persist();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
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
