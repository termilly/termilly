// @ts-check
// The switch between a workspace's two views, Tiles and Focus (js/workspaceview.js), first in the Workspaces bar.

import { on, activeWs, EVENTS } from './store.js';
import { setWorkspaceView } from './panes.js';
import { find, targetOf } from './dom.js';
import { smallPixelIconOfRows } from './pixelicon.js';
import { WORKSPACE_VIEW, isFocusView } from './workspaceview.js';

/** What a button of the switch shows: its view. */
const VIEW = 'data-ws-view';
const FRAME = '###########', SIDES = '#.........#', HALVES = '#....#....#', BLOCK = '#..#####..#';

/** Each view: what it does, and its icon. */
const VIEWS = Object.freeze([
  { id: WORKSPACE_VIEW.tiles, title: 'Tiles: all terminals side by side',
    icon: smallPixelIconOfRows(['', FRAME, HALVES, HALVES, HALVES, FRAME, HALVES, HALVES, HALVES, FRAME]) },
  { id: WORKSPACE_VIEW.focus, title: 'Focus: one terminal at a time',
    icon: smallPixelIconOfRows(['', FRAME, SIDES, BLOCK, BLOCK, BLOCK, BLOCK, BLOCK, SIDES, FRAME]) },
]);

/** @param {Workspace} ws */
const buttonsHtml = ws => VIEWS.map(v => {
  const on = isFocusView(ws) === (v.id === WORKSPACE_VIEW.focus);
  return `<button ${VIEW}="${v.id}" class="${on ? 'on' : ''}" aria-pressed="${on}" title="${v.title}">${v.icon}</button>`;
}).join('');

/** From one view to the other. */
export const toggleWorkspaceView = () => setWorkspaceView(activeWs(), isFocusView(activeWs()) ? WORKSPACE_VIEW.tiles : WORKSPACE_VIEW.focus);

const home = find(document, '#sidebar .side-actions');
const el = document.createElement('span');
el.className = 'view-switch';
el.setAttribute('role', 'group');
el.addEventListener('click', e => {
  const view = targetOf(e).closest(`[${VIEW}]`)?.getAttribute(VIEW);
  if (view) setWorkspaceView(activeWs(), view);
});
// The keyboard stays in the terminal.
el.addEventListener('mousedown', e => e.preventDefault());

function draw() {
  const ws = activeWs();
  // The splits have nothing to show in Focus (css/focusview.css).
  document.body.dataset.view = isFocusView(ws) ? WORKSPACE_VIEW.focus : WORKSPACE_VIEW.tiles;
  if (!ws) return el.remove();
  const html = buttonsHtml(ws);
  if (el.innerHTML !== html) el.innerHTML = html;
  if (el.parentElement !== home) home.prepend(el);
}

on(EVENTS.workspaces, draw);
draw();
