// @ts-check
// Git, To do and Notepad pages sent to a workspace (js/workspacetools.js), rules only: what a workspace has, which one
// is in front, how wide its page is, and what of it comes back after a restart.

import { isFocusView } from './workspaceview.js';

/** @typedef {import('./workspacetooltypes.js').WorkspaceTool} WorkspaceTool */

/** What can be sent to a workspace: To do once, Git once and once more per worktree, the Notepad a page at a time. */
export const TOOL = Object.freeze({ git: 'git', notepad: 'notepad', todo: 'todo' });
/** How wide a tool's page is: as the workspace, a column as the chat, or in Tiles as its tile. */
export const TOOL_WIDTH = Object.freeze({ full: 'full', column: 'column', tile: 'tile' });
const KINDS = new Set(/** @type {string[]} */ (Object.values(TOOL)));
/** Those as wide as the workspace until the user picks otherwise: Git's diffs need the room. */
const FULL_AT_FIRST = new Set(/** @type {string[]} */ ([TOOL.git]));

/** What a tool is found by in its workspace: its kind, and a Notepad page by its id or a worktree's Git by its folder too. @param {WorkspaceTool} tool */
export const toolKey = ({ kind, page, folder }) => (page ?? folder ? `${kind}:${page ?? folder}` : kind);

/** @param {Workspace | null | undefined} ws @returns {WorkspaceTool[]} */
export const toolsOf = ws => ws?.tools ?? [];

/** @param {Workspace | null | undefined} ws @param {string | null | undefined} key */
export const toolIn = (ws, key) => toolsOf(ws).find(tool => toolKey(tool) === key) ?? null;

/** The tool the user is in, if it isn't a terminal. @param {Workspace | null | undefined} ws */
export const frontTool = ws => (ws?.toolFront ? toolIn(ws, ws.toolFront) : null);

/** Whether a tool stands in place of the workspace's terminals: in Focus, which shows one thing at a time. @param {Workspace | null | undefined} ws */
export const toolCovers = ws => !!ws && isFocusView(ws) && !!frontTool(ws);

/** Whether a workspace with no terminals shows its tools rather than its own page. @param {Workspace} ws */
export const toolsFill = ws => !ws.root && toolsOf(ws).length > 0 && (!isFocusView(ws) || toolCovers(ws));

/** Whether its page is as wide as the workspace, or a column as wide as the chat. @param {WorkspaceTool} tool */
export const isFull = tool => tool.full ?? FULL_AT_FIRST.has(tool.kind);

/**
 * The tool of each kind that's shown itself, as there's one Git, one To do and one Notepad: the one in front, else the one
 * shown last, else the first.
 * @param {Workspace} ws
 * @param {Iterable<string>} last the keys of those shown last
 */
export function liveTools(ws, last) {
  const before = new Set(last);
  /** @type {Map<string, WorkspaceTool>} */
  const live = new Map();
  for (const tool of toolsOf(ws)) {
    const key = toolKey(tool);
    if (!live.has(tool.kind) || key === ws.toolFront || (before.has(key) && toolIn(ws, ws.toolFront)?.kind !== tool.kind)) live.set(tool.kind, tool);
  }
  return live;
}

/**
 * Adds a tool after the others; there already, it stays as it is.
 * @param {Workspace} ws
 * @param {WorkspaceTool} tool
 */
export function addTool(ws, tool) {
  if (!toolIn(ws, toolKey(tool))) ws.tools = [...toolsOf(ws), { ...tool }];
}

/** @param {Workspace} ws @param {string} key */
export function dropTool(ws, key) {
  ws.tools = toolsOf(ws).filter(tool => toolKey(tool) !== key);
  if (ws.toolFront === key) ws.toolFront = undefined;
}

/** Whether a saved tool is one there is. @param {any} tool @param {Set<string>} pages the Notepad's pages by id */
const isKnown = (tool, pages) => KINDS.has(tool?.kind) && (tool.kind !== TOOL.notepad || pages.has(tool.page));

/**
 * What of a workspace's saved tools comes back: not a Notepad page that's gone, nor anything a damaged file made up.
 * @param {Workspace} ws
 * @param {string[]} pageIds
 */
export function restoreTools(ws, pageIds) {
  const pages = new Set(pageIds), saved = Array.isArray(ws.tools) ? ws.tools : [];
  const front = ws.toolFront;
  ws.tools = undefined;
  for (const { kind, page, folder, full } of saved.filter(tool => isKnown(tool, pages))) {
    addTool(ws, { kind, ...(kind === TOOL.notepad ? { page } : {}), ...(kind === TOOL.git && folder && typeof folder === 'string' ? { folder } : {}), ...(typeof full === 'boolean' ? { full } : {}) });
  }
  ws.toolFront = toolIn(ws, front) ? front : undefined;
  if (!(ws.toolShare && ws.toolShare.ratio > 0 && ws.toolShare.ratio < 1)) ws.toolShare = undefined;
}

/** What's saved of them with the workspace. @param {Workspace} ws */
export const savedTools = ws => (toolsOf(ws).length ? { tools: ws.tools, toolFront: ws.toolFront, toolShare: ws.toolShare } : {});
