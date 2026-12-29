// @ts-check
// The sidebar's Windows group (research/mockups/sidebar-windows, E): the Notepad, Git, To do, Schedules and Settings while
// they're open, and under each what of it is in a workspace (js/workspacetools.js): Notepad pages, and Git per branch or
// worktree. A click on a window opens it, its arrow folds what's under it, and the x closes a window or takes a page out
// of its workspace. A window that's closed stays, quieter, while a workspace has something of it. Grouped by workspace, the
// open windows come first, then each workspace's name with what it has.

import { state, persist, emit, getSetting, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { appWindows, windowOf } from './windowlist.js';
import { hostOf, removeTool } from './workspacetools.js';
import { REMOVE_LABEL } from './workspacetoolmenu.js';
import { toolsOf, toolKey } from './workspacetoolrules.js';
import { toolAt, toolAttributes, isToolHere } from './workspacetoolrows.js';
import { GROUP, cleanedGroups } from './sidebargrouprules.js';
import { byWorkspaceHtml, placeOfWorkspace } from './sidebargroupplaces.js';

/** @typedef {import('./workspacetooltypes.js').WorkspaceTool} WorkspaceTool */
/** @typedef {{ ws: Workspace, tool: WorkspaceTool }} Kid what a workspace has of a window */
/** @typedef {{ kind: string, window: import('./windowlist.js').AppWindow, open: boolean, kids: Kid[] }} Root */

/** A window's row, its arrow, and the x on any row here. */
const ROOT = 'data-window';
const FOLD = 'data-window-fold';
const CLOSE = 'data-window-close';
const UNDER_SETTING = 'interface.windowsUnderTerminals';
const INLINE_SETTING = 'interface.windowPlaceInline';
const CLOSE_LABEL = 'Close';

/** The windows to list, each with what workspaces have of it. @returns {Root[]} */
const roots = () => appWindows()
  .map(({ kind, window }) => ({ kind, window, open: window.isOpen(), kids: state.workspaces.flatMap(ws => toolsOf(ws).filter(tool => tool.kind === kind).map(tool => ({ ws, tool }))) }))
  .filter(root => root.open || root.kids.length);

/** The pages over the terminals that are open (Settings): their row is the way back to them. */
const openPages = () => roots().filter(root => root.open && root.window.inFront);

/** How many of them there are: they're listed while the user has the Windows group off too. */
export const openPageCount = () => openPages().length;

/** How many are open: the windows, and what workspaces have of them. */
export const windowCount = () => roots().reduce((sum, root) => sum + Number(root.open) + root.kids.length, 0);

/** Whether a workspace's rows list what was sent there too: always while the Windows group doesn't show. */
export const toolsUnderTerminals = () => getSetting(UNDER_SETTING) !== false || !cleanedGroups(state.sidebar.groups).shown.includes(GROUP.windows);

const folded = () => state.sidebar.foldedWindows ?? [];
const iconHtml = (/** @type {string} */ svg) => `<span class="sg-icon">${svg}</span>`;
const endHtml = (/** @type {number} */ count) => (count ? `<span class="sg-end">${count}</span>` : '');
const closeHtml = (/** @type {string} */ title) => `<span class="win-close" ${CLOSE} role="button" title="${title}">${ICONS.cross}</span>`;

/** @param {Kid} kid @param {boolean} covered @param {boolean} under its workspace's name is over it, not its window */
function kidHtml({ ws, tool }, covered, under) {
  const host = hostOf(tool.kind), { name, what } = host.listed?.(ws, tool, under) ?? { name: host.name(ws, tool), what: under ? '' : ws.name };
  const nameHtml = `<span class="name">${escapeHtml(name)}</span>`, whatHtml = what ? `<span class="sg-what">${escapeHtml(what)}</span>` : '';
  return `<button class="tab-row sg-row${under ? '' : ' win-kid'}${isToolHere(ws, tool, covered) ? ' focused' : ''}" ${toolAttributes(ws, tool)}>${iconHtml(host.icon)}`
    + `${under || getSetting(INLINE_SETTING) ? nameHtml + whatHtml : `<span class="win-text">${nameHtml}${whatHtml}</span>`}`
    + `${endHtml(host.count?.(ws, tool) ?? 0)}${closeHtml(REMOVE_LABEL)}</button>`;
}

/** @param {Root} root @param {boolean} covered */
function rootHtml({ kind, window, open, kids }, covered) {
  const shown = kids.length > 0 && !folded().includes(kind);
  const arrow = kids.length ? `<span class="ws-chev win-fold" ${FOLD}="${kind}" role="button" aria-expanded="${shown}">${ICONS.foldArrow}</span>` : '';
  const what = window.what?.() ?? '';
  return `<button class="tab-row sg-row win-root${shown ? ' open' : ''}${open ? '' : ' shut'}${window.inFront?.() ? ' focused' : ''}" ${ROOT}="${kind}">${arrow}${iconHtml(window.icon)}<span class="name">${escapeHtml(window.label)}</span>`
    + `${what ? `<span class="sg-what">${escapeHtml(what)}</span>` : ''}`
    + `${endHtml(window.count?.() || (shown ? 0 : kids.length))}${open ? closeHtml(CLOSE_LABEL) : ''}</button>`
    + (shown ? kids.map(kid => kidHtml(kid, covered, false)).join('') : '');
}

/** The rows by workspace: the open windows, then what each workspace has. @param {boolean} covered */
function placedRowsHtml(covered) {
  const all = roots();
  const kids = state.workspaces.flatMap(ws => all.flatMap(root => root.kids.filter(kid => kid.ws === ws))).map(kid => ({ ...kid, place: placeOfWorkspace(kid.ws) }));
  return all.filter(root => root.open).map(root => rootHtml({ ...root, kids: [] }, covered)).join('') + byWorkspaceHtml(kids, kid => kidHtml(kid, covered, true));
}

/**
 * The group's rows.
 * @param {boolean} covered a page covers the workspace, so none of them is where the user is
 * @param {boolean} [byWorkspace]
 */
export const windowRowsHtml = (covered, byWorkspace = false) => (byWorkspace ? placedRowsHtml(covered) : roots().map(root => rootHtml(root, covered)).join(''));

/** Only the open pages' rows, for when the user has the group off. @param {boolean} covered */
export const pageRowsHtml = covered => openPages().map(root => rootHtml(root, covered)).join('');

/** @param {string} kind */
function fold(kind) {
  const now = folded();
  state.sidebar.foldedWindows = now.includes(kind) ? now.filter(k => k !== kind) : [...now, kind];
  persist();
  emit(EVENTS.sidebar);
}

/** @param {Element} from @param {string} attribute */
const valueOf = (from, attribute) => from.closest(`[${attribute}]`)?.getAttribute(attribute) ?? null;

/**
 * A click on a window's row, its arrow or an x; true when it was one. A click on what's in a workspace is that row's own
 * (js/workspacetoolrows.js).
 * @param {MouseEvent} e
 */
export function onWindowClick(e) {
  const target = targetOf(e), kind = valueOf(target, FOLD), window = windowOf(valueOf(target, ROOT));
  if (kind) fold(kind);
  else if (target.closest(`[${CLOSE}]`)) {
    const at = toolAt(e);
    if (at) removeTool(at.ws, toolKey(at.tool));
    else window?.close();
  } else if (window) window.open();
  else return false;
  return true;
}

/**
 * A window's menu; null when the event isn't on one that's open.
 * @param {MouseEvent} e
 * @returns {import('./popups.js').MenuEntry[] | null}
 */
export function windowMenuItems(e) {
  const window = windowOf(valueOf(targetOf(e), ROOT));
  return window?.isOpen() ? [{ label: CLOSE_LABEL, icon: ICONS.close, action: () => void window.close() }] : null;
}
