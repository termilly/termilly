// @ts-check
// The sidebar's rows of what was sent to a workspace (js/workspacetools.js), after its terminals: Git with how many files
// changed, To do with how many tasks are open, and Notepad pages.

import { state, wsById } from './store.js';
import { escapeHtml } from './ui.js';
import { showMenu } from './popups.js';
import { targetOf } from './dom.js';
import { goToTool, hostOf } from './workspacetools.js';
import { toolMenu } from './workspacetoolmenu.js';
import { toolsOf, toolKey, toolIn, frontTool } from './workspacetoolrules.js';

/** A row's tool, by its key, and its workspace. */
export const TOOL_ROW = 'data-tool';
const ROW_WORKSPACE = 'data-tool-ws';

/**
 * Whether the user is in a tool: in front in the workspace they're in, with no page over that (covered).
 * @param {Workspace} ws @param {import('./workspacetooltypes.js').WorkspaceTool} tool @param {boolean} covered
 */
export const isToolHere = (ws, tool, covered) => ws.id === state.activeId && !covered && frontTool(ws) === tool;

/** What a row carries to be found by. @param {Workspace} ws @param {import('./workspacetooltypes.js').WorkspaceTool} tool */
export const toolAttributes = (ws, tool) => `${TOOL_ROW}="${escapeHtml(toolKey(tool))}" ${ROW_WORKSPACE}="${escapeHtml(ws.id)}"`;

/**
 * @param {Workspace} ws
 * @param {boolean} covered a page covers the workspace, so none of its rows is where the user is
 */
export function toolRowsHtml(ws, covered) {
  return toolsOf(ws).map(tool => {
    const host = hostOf(tool.kind), count = host.count?.(ws, tool) ?? 0;
    return `<button class="tab-row tool-row${isToolHere(ws, tool, covered) ? ' focused' : ''}" ${toolAttributes(ws, tool)}>`
      + `<span class="badge small">${host.icon}</span><span class="name">${escapeHtml(host.name(ws, tool))}</span><span class="chips">${count ? `<span class="sent-count">${count}</span>` : ''}</span></button>`;
  }).join('');
}

/** The tool a row is, if the event is on one. @param {Event} e */
export function toolAt(e) {
  const row = targetOf(e).closest(`[${ROW_WORKSPACE}]`);
  const ws = wsById(row?.getAttribute(ROW_WORKSPACE));
  const tool = toolIn(ws, row?.getAttribute(TOOL_ROW));
  return ws && tool ? { ws, tool } : null;
}

/** A click on one of the rows goes there; true when it was one. @param {MouseEvent} e */
export function onToolClick(e) {
  const at = toolAt(e);
  if (at) goToTool(at.ws, toolKey(at.tool));
  return !!at;
}

/** @param {MouseEvent} e */
export function onToolMenu(e) {
  const at = toolAt(e);
  if (at) showMenu(toolMenu(at.ws, at.tool), { x: e.clientX, y: e.clientY });
  return !!at;
}
