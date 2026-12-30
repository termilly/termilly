// @ts-check
// Linking Git, To do or a Notepad page to the workspace in front: from its menu, or dropped on that workspace in the
// sidebar; and the menu of one that is in a workspace (js/workspacetools.js).

import { state } from './store.js';
import { SEPARATOR } from './popups.js';
import { ICONS } from './ui.js';
import { sendTool, removeTool, openOut, setWide, lentTool, hostOf } from './workspacetools.js';
import { toolKey, isFull, TOOL_WIDTH } from './workspacetoolrules.js';
import { targetOf } from './dom.js';
import { isFocusView } from './workspaceview.js';
import { isPageInFront } from './panes.js';

/** @typedef {import('./workspacetooltypes.js').WorkspaceTool} WorkspaceTool */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */

const LINK_LABEL = 'Link to Workspace';
export const REMOVE_LABEL = 'Remove from workspace';
/** Where a workspace is in the sidebar, to drop a tool on: with its rows, or its tile. */
const DROP_ON = '#sidebar :is(.ws-item, .rail-tile)[data-ws]';
/** What stands for a workspace where a dragged panel's edges do (js/panes.js DockSpot). */
const WORKSPACE_SPOT = 'workspace:';

/** The workspace a tool can be linked to: the one in front, if it's this PC's and no page covers it; a tmux window's isn't saved. */
const linkable = () => (isPageInFront() ? null : state.workspaces.find(ws => ws.id === state.activeId && !ws.tmux) ?? null);

/** The menu of a tool in a workspace, on its row and its page. @param {Workspace} ws @param {WorkspaceTool} tool @returns {MenuEntry[]} */
export function toolMenu(ws, tool) {
  const wide = isFull(tool);
  return [
    // In Tiles its page is as wide as its tile.
    ...(isFocusView(ws) ? /** @type {MenuEntry[]} */ ([
      { id: 'column', label: COLUMN_LABEL, picked: !wide, action: () => setWide(ws, tool, false) },
      { id: 'fullWidth', label: FULL_LABEL, picked: wide, action: () => setWide(ws, tool, true) },
      SEPARATOR,
    ]) : []),
    { id: 'openOut', label: 'Open in a window', icon: ICONS.detach, disabled: hostOf(tool.kind).canOpenOut?.(ws, tool) === false, action: () => openOut(ws, tool) },
    { id: 'removeTool', label: REMOVE_LABEL, icon: ICONS.close, action: () => removeTool(ws, toolKey(tool)) },
  ];
}

/** The page's width, on its title bar: a sheet as wide as the workspace, and one as wide as the chat; the one it hasn't shows (css/workspacetools.css). */
const FULL_ICON = '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11"/></svg>';
const COLUMN_ICON = '<svg viewBox="0 0 16 16"><rect x="4.5" y="2.5" width="7" height="11"/></svg>';
const FULL_LABEL = 'Full width';
const COLUMN_LABEL = 'Column';
export const WIDTH_HTML = `<button class="pane-btn tool-width to-full" data-tool-width="${TOOL_WIDTH.full}" title="${FULL_LABEL}" aria-label="${FULL_LABEL}">${FULL_ICON}</button>`
  + `<button class="pane-btn tool-width to-column" data-tool-width="${TOOL_WIDTH.column}" title="${COLUMN_LABEL}" aria-label="${COLUMN_LABEL}">${COLUMN_ICON}</button>`;

/** Makes the width's buttons on a tool's title bar work. @param {HTMLElement} head @param {string} kind */
export function wireWidth(head, kind) {
  head.addEventListener('click', e => {
    const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-tool-width]')), at = lentTool(kind);
    if (button && at) setWide(at.ws, at.tool, button.dataset.toolWidth === TOOL_WIDTH.full);
  });
}

/**
 * What a tool's own menu has of this: its workspace's entries while it's in one, else Link to Workspace.
 * @param {string} kind
 * @param {() => WorkspaceTool | null} now what would be linked; null when there's nothing to
 * @returns {MenuEntry[]}
 */
export function placeEntries(kind, now) {
  const at = lentTool(kind);
  return at ? toolMenu(at.ws, at.tool) : [sendEntry(now())];
}

/** @param {WorkspaceTool | null} tool @returns {MenuEntry} */
export const sendEntry = tool => ({
  id: 'sendTo', label: LINK_LABEL, icon: ICONS.move, disabled: !tool || !linkable(),
  action: () => {
    const ws = linkable();
    if (tool && ws) sendTool(tool, ws);
  },
});

/**
 * A tool dragged by its title onto the workspace in front, in the sidebar. One that's in it stays there when dropped on
 * another.
 * @param {string} kind
 * @param {() => WorkspaceTool | null} now
 */
export function sendByDrag(kind, now) {
  return {
    /** @param {number} x @param {number} y @returns {import('./panes.js').DockSpot | null} */
    at(x, y) {
      const row = /** @type {HTMLElement | null} */ (document.elementFromPoint(x, y)?.closest(DROP_ON) ?? null);
      const ws = linkable();
      if (!row) return null;
      const elsewhere = row.dataset.ws !== state.activeId;
      // Not to be taken for a drop outside, which opens a window and takes the tool out of its workspace.
      if (elsewhere && lentTool(kind)) return { side: WORKSPACE_SPOT + row.dataset.ws, zone: null, label: '' };
      if (elsewhere || !ws || lentTool(kind) || !now()) return null;
      return { side: WORKSPACE_SPOT + ws.id, zone: row.getBoundingClientRect(), label: ws.name };
    },
    /** Sends it there; false when the spot is an edge. @param {string} side */
    to(side) {
      const ws = linkable(), tool = now();
      if (ws && tool && side === WORKSPACE_SPOT + ws.id) sendTool(tool, ws);
      return side.startsWith(WORKSPACE_SPOT);
    },
  };
}
