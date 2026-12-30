// @ts-check
// The switch between a workspace's views, Tiles, Focus and Agentic (js/workspaceview.js), first in the Workspaces bar.
// While that's away (js/agenticaway.js), in the title bar, or in the window's corner while that hides itself too.

import { on, activeWs, EVENTS } from './store.js';
import { setWorkspaceView } from './panes.js';
import { find, targetOf, TITLEBAR_ID } from './dom.js';
import { isSidebarAway, corner } from './agenticaway.js';
import { titleBarHides } from './toolbarstyle.js';
import { smallPixelIconOfRows } from './pixelicon.js';
import { WORKSPACE_VIEW, isFocusView, viewOf, viewsFor } from './workspaceview.js';

/** What a button of the switch shows: its view. */
const VIEW = 'data-ws-view';
const FRAME = '###########', SIDES = '#.........#', HALVES = '#....#....#', BLOCK = '#..#####..#';
const STOP = '#...#.....#', STOP_TEXT = '#.#.#.###.#';

/** Each view: what it does, and its icon. */
const VIEWS = Object.freeze([
  { id: WORKSPACE_VIEW.tiles, title: 'Tiles: all terminals side by side',
    icon: smallPixelIconOfRows(['', FRAME, HALVES, HALVES, HALVES, FRAME, HALVES, HALVES, HALVES, FRAME]) },
  { id: WORKSPACE_VIEW.focus, title: 'Focus: one terminal at a time',
    icon: smallPixelIconOfRows(['', FRAME, SIDES, BLOCK, BLOCK, BLOCK, BLOCK, BLOCK, SIDES, FRAME]) },
  { id: WORKSPACE_VIEW.agentic, title: 'Agentic: one chat, its agents and events in the workspace',
    icon: smallPixelIconOfRows(['', FRAME, STOP, STOP_TEXT, STOP, STOP_TEXT, STOP, STOP_TEXT, STOP, FRAME]) },
]);

/** @param {Workspace} ws */
const buttonsHtml = ws => VIEWS.filter(v => viewsFor(ws).includes(v.id)).map(v => {
  const on = viewOf(ws) === v.id;
  return `<button ${VIEW}="${v.id}" class="${on ? 'on' : ''}" aria-pressed="${on}" title="${v.title}">${v.icon}</button>`;
}).join('');

/** From Tiles to Focus, and from one terminal at a time back to Tiles. */
export const toggleWorkspaceView = () => setWorkspaceView(activeWs(), isFocusView(activeWs()) ? WORKSPACE_VIEW.tiles : WORKSPACE_VIEW.focus);

const home = find(document, '#sidebar .side-actions');
/** On macOS the window's lights stay first in the title bar. */
const titleBarPart = find(document, `#${TITLEBAR_ID} .tb-left > .brand`);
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
  if (!isSidebarAway()) {
    if (el.parentElement !== home) home.prepend(el);
  } else if (titleBarHides()) {
    if (el.parentElement !== corner) corner.append(el);
  } else if (el.nextElementSibling !== titleBarPart) titleBarPart.before(el);
}

for (const event of [EVENTS.workspaces, EVENTS.sidebar, EVENTS.settings]) on(event, draw);
draw();
