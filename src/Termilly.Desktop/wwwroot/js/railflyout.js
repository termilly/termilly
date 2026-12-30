// @ts-check
// The icon rail's flyout: a workspace's terminals beside its tile, joined to it. It shows while the pointer is on either,
// or stays when pinned: the terminals then make room for it, and it goes along to the workspace the user goes to.

import { state, on, persist, wsById, EVENTS } from './store.js';
import { escapeHtml, cssColor, ICONS } from './ui.js';
import { byId, targetOf, MOUSE_OVER, SIDEBAR_ID, RAIL_LIST_ID } from './dom.js';
import { patchHtml } from './patchdom.js';
import { scheduleFit } from './terminals.js';
import { placeFlyout, pinnedOn } from './railflyoutrules.js';
import { sidebarForm, setSidebarForm, SIDEBAR_FORM } from './sidebarform.js';

/** Its class while it's shown, and what the page says while it's pinned (css/sidebarrail.css). */
const SHOWN = 'show';
const PINNED = 'pinned';
const PIN_BUTTON = '[data-fly-pin]';
const PIN_TITLE = Object.freeze({ on: 'Unpin', off: 'Pin next to the chat' });
/** The workspaces that have a shortcut. */
const WITH_KEYS = 9;

export const RAIL_TILE = '.rail-tile';
const sidebar = byId(SIDEBAR_ID);
const rail = byId(RAIL_LIST_ID);
const flyout = byId('ws-flyout');

/** The active workspace as last seen: a pinned one follows when it changes. @type {string | null} */
let activeBefore = null;

/** @param {string | undefined} id */
const tileOf = id => /** @type {HTMLElement | null} */ (id ? rail.querySelector(`[data-ws="${CSS.escape(id)}"]`) : null);

/** Whether a workspace has a tile: another computer's can be the active one, but has none. @param {string | null | undefined} id */
const hasTile = id => state.workspaces.some(ws => ws.id === id);
/** Whether it's pinned now: as a line, the sidebar has no rail to join it to. */
const isPinned = () => !!state.sidebar.railPinned && sidebarForm() === SIDEBAR_FORM.rail;

/** The workspace it's pinned on, while the rail is there to join it to. */
function pinnedWorkspace() {
  const { railPinned } = state.sidebar;
  if (!railPinned) return undefined;
  const active = hasTile(state.activeId) ? state.activeId : null;
  state.sidebar.railPinned = pinnedOn({ pinned: railPinned, before: activeBefore ?? active, active, exists: hasTile });
  activeBefore = active;
  return isPinned() && hasTile(state.sidebar.railPinned) ? wsById(state.sidebar.railPinned) : undefined;
}

/** @param {Workspace} ws @param {HTMLElement} tile */
function headHtml(ws, tile) {
  const i = state.workspaces.indexOf(ws), pinned = isPinned();
  // The tile again, on the flyout's own ground: the sidebar cuts off what reaches past its edge.
  return `<div class="fly-tab" aria-hidden="true"><div class="${tile.className}" style="--c:${cssColor(ws.color)}">${tile.innerHTML}</div></div>
    <div class="fly-head"><span class="ws-dot" style="background:${cssColor(ws.color)}"></span><span class="fly-name">${escapeHtml(ws.name)}</span>
      ${i < WITH_KEYS ? `<span class="fly-key"><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>${i + 1}</kbd></span>` : ''}
      <button class="side-btn fly-pin" data-fly-pin aria-pressed="${pinned}" title="${pinned ? PIN_TITLE.on : PIN_TITLE.off}">${ICONS.pin}</button></div>`;
}

/** Puts it on the sidebar's edge line, level with its tile. */
function place() {
  const tile = tileOf(flyout.dataset.ws);
  if (!tile || !flyout.classList.contains(SHOWN)) return;
  const box = sidebar.getBoundingClientRect();
  // Over the sidebar's own right line, so there is one line and not two.
  const edge = box.right - (sidebar.offsetWidth - sidebar.clientWidth - sidebar.clientLeft);
  const at = placeFlyout({ tile: tile.getBoundingClientRect(), rail: rail.getBoundingClientRect(), edge, height: flyout.offsetHeight, windowHeight: innerHeight });
  for (const [name, px] of Object.entries({ '--fly-left': edge, '--fly-top': at.top, '--tab-top': at.tabTop, '--tab-width': at.tabWidth })) flyout.style.setProperty(name, `${px}px`);
  flyout.classList.toggle('level', at.level);
  flyout.classList.toggle('joined', at.joined);
}

/** A workspace's rows as the list has them, and what makes them fit once drawn (js/sidebar.js).
 * @type {{ rowsHtml: (ws: Workspace) => string, fit: (rows: HTMLElement) => void }} */
let rows = { rowsHtml: () => '', fit: () => {} };

/** @param {HTMLElement | null} tile */
function show(tile) {
  const ws = tile && sidebarForm() !== SIDEBAR_FORM.open ? wsById(tile.dataset.ws) : undefined;
  if (!tile || !ws) return void flyout.classList.remove(SHOWN);
  flyout.dataset.ws = ws.id;
  patchHtml(flyout, `${headHtml(ws, tile)}<div class="fly-rows">${rows.rowsHtml(ws)}</div>`);
  flyout.classList.add(SHOWN);
  place();
  rows.fit(flyout);
}

/** Away, or back to the workspace it's pinned on. */
const hide = () => show(tileOf(pinnedWorkspace()?.id));

/** Drawn again for what changed: the workspace it shows, or the one it's pinned on now. */
function refresh() {
  const before = state.sidebar.railPinned, pinned = pinnedWorkspace();
  if (pinned) document.body.dataset.flyout = PINNED;
  else delete document.body.dataset.flyout;
  const shown = flyout.classList.contains(SHOWN) ? flyout.dataset.ws : undefined;
  // One pointed at that was closed meanwhile gives way to it too.
  show(tileOf(pinned && (pinned.id !== before || !hasTile(shown)) ? pinned.id : shown));
}

function togglePin() {
  if (isPinned()) delete state.sidebar.railPinned;
  else {
    state.sidebar.railPinned = flyout.dataset.ws;
    activeBefore = state.activeId;
    // From the line, the rail it's joined to stays too.
    if (sidebarForm() === SIDEBAR_FORM.line) setSidebarForm(SIDEBAR_FORM.rail);
  }
  refresh();
  scheduleFit();
  persist();
}

/** @param {typeof rows} given */
export function wireRailFlyout(given) {
  rows = given;
  rail.addEventListener(MOUSE_OVER, e => {
    const tile = /** @type {HTMLElement | null} */ (targetOf(e).closest(RAIL_TILE));
    if (tile) show(tile);
  });
  for (const [from, to] of [[sidebar, flyout], [flyout, sidebar]]) {
    from.addEventListener('mouseleave', e => {
      if (!to.contains(/** @type {Node | null} */ (e.relatedTarget))) hide();
    });
  }
  flyout.addEventListener('mousedown', e => { if (targetOf(e).closest(PIN_BUTTON)) e.preventDefault(); });
  flyout.addEventListener('click', e => { if (targetOf(e).closest(PIN_BUTTON)) togglePin(); });
  // Another form of the sidebar: at once, not with the next drawing. The event also tells of much else.
  let formBefore = sidebarForm();
  on(EVENTS.sidebar, () => {
    if (sidebarForm() === formBefore) return;
    formBefore = sidebarForm();
    hide();
    refresh();
  });
  rail.addEventListener('scroll', place);
  addEventListener('resize', place);
  const moved = new ResizeObserver(place);
  for (const el of [sidebar, rail]) moved.observe(el);
  return { el: flyout, hide, refresh };
}
