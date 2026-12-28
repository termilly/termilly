// @ts-check
// Sending Git, To do or a Notepad page to a workspace: from its menu, or dropped on a workspace in the sidebar; and the
// menu of one that is in a workspace (js/workspacetools.js).

import { state } from './store.js';
import { SEPARATOR } from './popups.js';
import { ICONS, cssColor } from './ui.js';
import { sendTool, moveTool, removeTool, openOut, setWide, lentTool, hostOf } from './workspacetools.js';
import { toolKey, isFull, TOOL_WIDTH } from './workspacetoolrules.js';
import { targetOf } from './dom.js';
import { isFocusView } from './workspaceview.js';

/** @typedef {import('./workspacetooltypes.js').WorkspaceTool} WorkspaceTool */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */

const SEND_LABEL = 'Send to workspace';
const MOVE_LABEL = 'Move to workspace';
export const REMOVE_LABEL = 'Remove from workspace';
/** Where a tool can be dropped in the sidebar: a workspace with its rows, or its tile. */
const DROP_ON = '#sidebar :is(.ws-item, .rail-tile)[data-ws]';
/** What stands for a workspace where a dragged panel's edges do (js/panes.js DockSpot). */
const WORKSPACE_SPOT = 'workspace:';

/** The workspaces a tool can go to: a tmux window's isn't saved. @param {Workspace | null} except */
const places = except => state.workspaces.filter(ws => ws !== except && !ws.tmux);

/** @param {Workspace | null} except @param {(ws: Workspace) => void} pick @returns {MenuEntry[]} */
const placeRows = (except, pick) => places(except).map(ws => ({
  label: ws.name, icon: `<span class="ws-swatch" style="background:${cssColor(ws.color)}"></span>`, action: () => pick(ws),
}));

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
    { id: 'moveTool', label: MOVE_LABEL, icon: ICONS.move, disabled: !places(ws).length, submenu: () => placeRows(ws, to => moveTool(ws, tool, to)) },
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
 * What a tool's own menu has of this: its workspace's entries while it's in one, else Send to workspace.
 * @param {string} kind
 * @param {() => WorkspaceTool | null} now what would be sent; null when there's nothing to
 * @returns {MenuEntry[]}
 */
export function placeEntries(kind, now) {
  const at = lentTool(kind);
  return at ? toolMenu(at.ws, at.tool) : [sendEntry(now())];
}

/** @param {WorkspaceTool | null} tool @returns {MenuEntry} */
export const sendEntry = tool => ({
  id: 'sendTo', label: SEND_LABEL, icon: ICONS.move, disabled: !tool || !places(null).length,
  submenu: () => placeRows(null, ws => { if (tool) sendTool(tool, ws); }),
});

/**
 * A tool dragged by its title onto a workspace in the sidebar.
 * @param {string} kind
 * @param {() => WorkspaceTool | null} now
 */
export function sendByDrag(kind, now) {
  return {
    /** @param {number} x @param {number} y @returns {import('./panes.js').DockSpot | null} */
    at(x, y) {
      const row = /** @type {HTMLElement | null} */ (document.elementFromPoint(x, y)?.closest(DROP_ON) ?? null);
      const ws = places(lentTool(kind)?.ws ?? null).find(w => w.id === row?.dataset.ws);
      if (!row || !ws || !(lentTool(kind) ?? now())) return null;
      return { side: WORKSPACE_SPOT + ws.id, zone: row.getBoundingClientRect(), label: ws.name };
    },
    /** Sends it there; false when the spot is an edge. @param {string} side */
    to(side) {
      const ws = side.startsWith(WORKSPACE_SPOT) ? places(null).find(w => w.id === side.slice(WORKSPACE_SPOT.length)) : null;
      const at = lentTool(kind), tool = at?.tool ?? now();
      if (ws && tool) {
        if (at) moveTool(at.ws, tool, ws);
        else sendTool(tool, ws);
      }
      return side.startsWith(WORKSPACE_SPOT);
    },
  };
}
