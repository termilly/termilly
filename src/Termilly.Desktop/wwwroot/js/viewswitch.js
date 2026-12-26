// @ts-check
// The switch between a workspace's two views, Tiles and Focus (js/workspaceview.js), in the place picked in Settings ›
// Appearance › Layout: with New terminal and the splits, at the title bar's left end, in the Workspaces bar, on the open
// workspace's row (js/sidebar.js draws it there) or in the window's status bar (js/windowbar.js).

import { state, on, activeWs, EVENTS } from './store.js';
import { setWorkspaceView } from './panes.js';
import { find, targetOf } from './dom.js';
import { smallPixelIconOfRows } from './pixelicon.js';
import { SETTING_VALUES } from './constants.js';
import { WORKSPACE_VIEW, WORKSPACE_VIEW_LABEL, isFocusView } from './workspaceview.js';
import { slidersOn } from './sidebarslider.js';

const { viewSwitchPlace } = SETTING_VALUES;

/** What a button of the switch shows: its view. */
const VIEW = 'data-ws-view';
const FRAME = '###########', SIDES = '#.........#', HALVES = '#....#....#', BLOCK = '#..#####..#';

/** Each view: its name, what it does, and its icon at the toolbar's size and at the bars' and the row's. */
const VIEWS = Object.freeze([
  { id: WORKSPACE_VIEW.tiles, label: WORKSPACE_VIEW_LABEL[WORKSPACE_VIEW.tiles], title: 'Tiles: all terminals side by side',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M8.5 2.5v11M1.5 8.5h13"/></svg>',
    small: smallPixelIconOfRows(['', FRAME, HALVES, HALVES, HALVES, FRAME, HALVES, HALVES, HALVES, FRAME]) },
  { id: WORKSPACE_VIEW.focus, label: WORKSPACE_VIEW_LABEL[WORKSPACE_VIEW.focus], title: 'Focus: one terminal at a time',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M5 6h6v4H5z" fill="currentColor" stroke="none"/></svg>',
    small: smallPixelIconOfRows(['', FRAME, SIDES, BLOCK, BLOCK, BLOCK, BLOCK, BLOCK, SIDES, FRAME]) },
]);

/** Where it is now. On the open workspace's row there is none with one workspace at a time: the Workspaces bar then. */
function placeNow() {
  const place = state.settings.interface.viewSwitchPlace ?? viewSwitchPlace.default;
  return place === viewSwitchPlace.workspace && slidersOn() ? viewSwitchPlace.sidebar : place;
}

/** @param {Workspace} ws @param {(view: typeof VIEWS[number]) => string} face */
const buttonsHtml = (ws, face) => VIEWS.map(v => {
  const on = isFocusView(ws) === (v.id === WORKSPACE_VIEW.focus);
  return `<button ${VIEW}="${v.id}" data-name="${v.label}" class="${on ? 'on' : ''}" aria-pressed="${on}" title="${v.title}">${face(v)}</button>`;
}).join('');

/**
 * The switch as markup for a place that draws itself (the workspace's row, the status bar); nothing when it's elsewhere.
 * @param {string} place
 * @param {Workspace | null | undefined} ws
 */
export const viewSwitchHtml = (place, ws) => (ws && ws.id === state.activeId && placeNow() === place
  ? `<span class="view-switch small" role="group">${buttonsHtml(ws, v => v.small)}</span>` : '');

/** A click on the switch, wherever it is; true when it was one. @param {MouseEvent} e */
export function onViewSwitchClick(e) {
  const view = targetOf(e).closest(`[${VIEW}]`)?.getAttribute(VIEW);
  if (!view) return false;
  setWorkspaceView(activeWs(), view);
  return true;
}

/** From one view to the other. */
export const toggleWorkspaceView = () => setWorkspaceView(activeWs(), isFocusView(activeWs()) ? WORKSPACE_VIEW.tiles : WORKSPACE_VIEW.focus);

/** The places it's put in as an element, first in each. @type {Readonly<Record<string, HTMLElement>>} */
const HOMES = Object.freeze({
  [viewSwitchPlace.toolbar]: find(document, '#terminal-tools'),
  [viewSwitchPlace.title]: find(document, '#titlebar .tb-left'),
  [viewSwitchPlace.sidebar]: find(document, '#sidebar .side-actions'),
});
/** How it looks in each of them. @type {Readonly<Record<string, (view: typeof VIEWS[number]) => string>>} */
const FACES = Object.freeze({
  [viewSwitchPlace.toolbar]: v => v.icon,
  [viewSwitchPlace.title]: v => v.label,
  [viewSwitchPlace.sidebar]: v => v.small,
});

const el = document.createElement('span');
el.setAttribute('role', 'group');
el.addEventListener('click', onViewSwitchClick);
// The keyboard stays in the terminal.
el.addEventListener('mousedown', e => e.preventDefault());

function draw() {
  const ws = activeWs(), place = placeNow(), home = HOMES[place];
  // The splits have nothing to show in Focus (css/focusview.css).
  document.body.dataset.view = isFocusView(ws) ? WORKSPACE_VIEW.focus : WORKSPACE_VIEW.tiles;
  if (!home || !ws) return el.remove();
  el.className = `view-switch ${place}${place === viewSwitchPlace.sidebar ? ' small' : ''}`;
  const html = buttonsHtml(ws, FACES[place]);
  if (el.innerHTML !== html) el.innerHTML = html;
  if (el.parentElement !== home) home.prepend(el);
}

for (const event of [EVENTS.settings, EVENTS.workspaces, EVENTS.sidebar]) on(event, draw);
draw();
