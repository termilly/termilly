// @ts-check
// This PC's workspaces move by dragging: a workspace's row in the sidebar, or its tile in the rail of a closed one. A
// line shows where it lands (js/listdrag.js). The order is the saved list's own, so Ctrl+Alt+1 to 9, the workspace
// menus and the phone follow it.

import { state, persist, emit, EVENTS } from './store.js';
import { wireListDrag } from './listdrag.js';
import { movedBefore } from './listorder.js';

/** A workspace's id on its item in the list and on its tile in the rail (js/sidebar.js). */
const WORKSPACE_ATTRIBUTE = 'data-ws';
/** What a drag carries: the workspace's id, under a type of its own so nothing else takes it for text. */
const DRAG_TYPE = 'application/x-termilly-workspace';
const ITEM = `.ws-item[${WORKSPACE_ATTRIBUTE}]`;
const ROW = '.ws-row, .ag-name';
const TILE = `.rail-tile[${WORKSPACE_ATTRIBUTE}]`;

/**
 * A workspace dropped where it goes: before another, or last.
 * @param {string} id @param {string | null} beforeId
 */
export function moveWorkspace(id, beforeId) {
  const ids = state.workspaces.map(w => w.id);
  const next = movedBefore(ids, id, beforeId);
  if (next === ids) return;
  state.workspaces = next.map(i => /** @type {typeof state.workspaces[number]} */ (state.workspaces.find(w => w.id === i)));
  persist();
  emit(EVENTS.workspaces);
}

/**
 * Lets the workspaces be dragged to another place, in the list and in the rail.
 * @param {HTMLElement} list @param {HTMLElement} rail
 */
export function wireWorkspaceDrag(list, rail) {
  wireListDrag(list, { item: ITEM, attribute: WORKSPACE_ATTRIBUTE, handle: ROW, type: DRAG_TYPE, move: moveWorkspace });
  wireListDrag(rail, { item: TILE, attribute: WORKSPACE_ATTRIBUTE, handle: TILE, type: DRAG_TYPE, move: moveWorkspace });
}
