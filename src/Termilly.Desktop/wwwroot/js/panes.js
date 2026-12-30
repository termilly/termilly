// @ts-check
// The workspace view: one layer per workspace (only the active one visible; the others keep running and
// stay laid out so their terminals keep the right size), the split layout inside it, and tab actions.

import { PAGE } from './protocol.js';
import { movedOut, takeFocus } from './dragout.js';
import { PANE_HEADER, DRAG_HANDLE, isOffGrip, wireOffGrip } from './panegrip.js';
import { keepElementScroll } from './scrollkeep.js';
import { SETTING_VALUES } from './constants.js';
import { send, request, platform, PLATFORM, mac } from './host.js';
import {
  state, on, emit, persist, newId, activeWs, isAway, behindFocus, firstShown, wsById, tabsOf, tabTitle, defaultProfile, ensureTag, activityOf, leaves, runsClaude,
  replaceNode, findLeaf, detachLeaf, groupOf, firstTabOf, markSeen, findPreview, withoutPreview, EVENTS, NODE, SPLIT,
  SPLIT_EVEN, TAB_WINDOW,
} from './store.js';
import { ICONS, tabBadgeHtml, activityHtml } from './ui.js';
import { closingLines } from './scrollback.js';
import { openTerminal, disposeTerminal, endTerminal, disposeView, scheduleFit, fitSoon, prepareStart, holdBack, isHeld } from './terminals.js';
import { isQuiet } from './outputquiet.js';
import { savedWhenClosed } from './agentoutput.js';
import { wake, restAside } from './hibernate.js';
import { DIRECTION } from './focusrules.js';
import { byId, find, targetOf, WORKSPACE_ID, CANVAS_2D, dragPointer, onMiddleClick, opensMenu, keepingSelectionIn, fullNameWhenCut } from './dom.js';
import { ENV_CLASS, ENV_COLOR } from './environments.js';
import { detach, closeWindow, focusWindow, setWindowTitle, OFFSET_PX, MIN_WIDTH_PX } from './windows.js';
import { followGpu } from './gpu.js';
import { openingView } from './agentview.js';
import { closedAgentSessionOf } from './agentsession.js';
import { startedByOf, terminalsOf, endedAs } from './closedorigin.js';
import { workSeen } from './workseen.js';
import { savedWorktreeOf } from './worksinrules.js';
import { WS_LAYER, ACTIVE_LAYER, PAGE_IN_FRONT, TAB_HIDDEN, TAB_LIST, TOOL_PANE, bringToFront, stopLeaving } from './workspacelayer.js';
import { animatesSwitch } from './workspaceswitch.js';
import { moveLayout, finishMoves } from './layoutmotion.js';
import { leavingOf } from './terminalleaving.js';
import { isFocusView, viewOf, WORKSPACE_VIEW } from './workspaceview.js';
import { focusLayer, showInFocus } from './focuslayer.js';
import { awayLayout } from './awaylayout.js';
import { backFrom, familyInFront, shownInFocus } from './focusviewrules.js';
import { frontTool, toolCovers, toolsFill } from './workspacetoolrules.js';

/** A pane's drop zones: beside it on a side, in it as a tab (center), or out into a window of its own. */
const ZONE = Object.freeze({ left: 'left', right: 'right', top: 'top', bottom: 'bottom', center: 'center', window: 'window' });

/** The body's class while there are no workspaces (app.css shows the no-workspaces state). */
export const NO_WORKSPACES = 'workspaceless';

/** A pane that's in a tab group but not its shown tab. */
export { TAB_HIDDEN };
/** A tab in a group's strip. */
const STRIP_TAB = 'strip-tab';
/** A strip tab's name (cut with an ellipsis when it's long). */
const STRIP_NAME = '.strip-name';
/** The body's class while a pane is dragged, and the dragged pane's own. */
const DRAGGING_PANE = 'dragging-pane';
const DRAG_SOURCE = 'drag-source';
/** The drop preview while it's shown, and while it's put in place without sliding there. */
const VISIBLE = 'visible';
const PLACING = 'placing';
/** The outline of a window going out follows the pointer: no sliding after it (css/tags.css). */
const FOLLOWS = 'follows';
/** A strip tab whose terminal wants attention. */
const ATTENTION = 'attention';

/** A pane at least this many times as wide as high splits side by side for a new terminal, else one above the other. */
const WIDE_FOR_TERMINAL = 1.6;
/** The same for the change preview, which wants less width. */
const WIDE_FOR_PREVIEW = 1.2;
/** How far a divider can go: the smaller side keeps at least this share of the split. */
const MIN_RATIO = 0.1;
const MAX_RATIO = 0.9;
/** A tab strip's < and > scroll it by this share of its width, and at least this much. */
const STRIP_SCROLL_SHARE = 0.7;
const STRIP_SCROLL_MIN_PX = 80;
/** Room left beside the shown tab when it's scrolled into the strip's view. */
const STRIP_TAB_MARGIN_PX = 4;
/** This close to the app window's edge (or past it), a dragged pane is dropped into a window of its own. */
const WINDOW_EDGE_PX = 8;
/** The size of a dragged pane's window outline at the most (it's the pane's size, smaller). */
const WINDOW_PREVIEW = Object.freeze({ w: 360, h: 240 });
/** A terminal dragged out: its window's outline, and the picture in it, at this share of the window's size (70% smaller). */
const WINDOW_SHOT_SCALE = 0.3;
/** How much of a pane's height, along its top and its bottom, splits it above or below (left or right in between). */
const TOP_BOTTOM_SHARE = 1 / 3;
/** How far around a compass cell the pointer still counts as on it. */
const CELL_SLACK_PX = 2;
/** A compass the pointer is at, and the cell it would drop on. */
const HOVER = 'hover';
const ACTIVE = 'active';
/** The drop outline while it shows a terminal's picture (app.css), and the CSS variable that holds it. */
const WITH_SHOT = 'with-shot';
const SHOT_VAR = '--shot';
/** The picture's kind: the host's (a JPEG), and the terminal's cut from it. */
const JPEG = 'image/jpeg';

/**
 * A pane's drop zone: beside it on a side, or in it as a tab (center).
 * @typedef {typeof ZONE[keyof typeof ZONE]} Zone
 */

/**
 * Where a dragged pane would land: the pane it goes to, the zone, and the area the drop preview covers. Out into a
 * window of its own, `over` is the pane whose compass cell it's on (none at the app window's edge). home: a detached
 * terminal back into a workspace with nothing on screen (target is itself).
 * @typedef {{ target: Tab, zone: Zone, rect: DOMRect, over?: Tab, home?: boolean, inPlace?: boolean }} Drop
 */

/**
 * What newTab is given: all of it optional. restore is a reopened terminal's saved output; setUp readies the new tab
 * before its shell starts (a reopened terminal's agent session to resume). briefed: its command starts an agent on a prompt
 * of Termilly's, which says all the agent is to know. reopened: the agent a closed terminal resumes and the worktree it
 * worked in (js/worktreeopen.js puts it where its workspace's agents work). worktree: open it in a new worktree,
 * whatever its workspace says (the + menu's row button): on the branch given (none: a placeholder the first prompt
 * names), from the base given (null: the branch checked out; undefined: what the workspace says). behind: one the user
 * didn't open: where one terminal shows at a time (Focus, Agentic), that one stays in front, never left for a moment.
 * @typedef {{ profile?: string | null, wsId?: string | null, dir?: 'row' | 'column', name?: string | null,
 *   tags?: string[], restore?: { lines: string[], closedAt: number }, cwd?: string | null, command?: string | null,
 *   note?: Note | null, tasks?: TodoTask[], briefed?: boolean, virtual?: Tab['virtual'], env?: Record<string, string> | null, team?: Tab['team'],
 *   setUp?: (tab: Tab) => void, reopened?: import('./worksinrules.js').ReopenedAgent, worktree?: AskedWorktree, behind?: boolean }} NewTabOptions
 * @typedef {import('./worksinrules.js').AskedWorktree} AskedWorktree
 */

/**
 * What createTab is given (a layout's terminal).
 * @typedef {{ wsId: string, profile?: string | null, name?: string | null, tags?: string[], cwd?: string | null,
 *   env?: Record<string, string> | null, command?: string | null, note?: Note | null }} CreateTabOptions
 */

/**
 * Builds a terminal's header (header.js gives it, as it sits above the panes).
 * @type {(tab: Tab) => HTMLElement}
 */
let headerBuilder = () => document.createElement('div');
/** @param {(tab: Tab) => HTMLElement} fn */
export const setHeaderBuilder = fn => { headerBuilder = fn; };

/**
 * Builds a terminal's status bar, under it (statusbar.js gives it, as it sits above the panes); none until then.
 * @type {(tab: Tab) => HTMLElement | null}
 */
let statusBuilder = () => null;
/** @param {(tab: Tab) => HTMLElement} fn */
export const setStatusBuilder = fn => { statusBuilder = fn; };

/**
 * The active workspace, made if there is none (workspaces.js gives it, as it sits above the panes).
 * @type {() => Workspace | null}
 */
let activeWorkspace = () => null;
/** @param {() => Workspace} fn */
export const setWorkspaceProvider = fn => { activeWorkspace = fn; };

/**
 * Closes a terminal as the user asks for it (worktreeclose.js gives it: one in a worktree asks first).
 * @type {(tab: Tab) => void}
 */
let closer = tab => closeTab(tab);
/** @param {(tab: Tab) => void} fn */
export const setCloser = fn => { closer = fn; };

// A module below the panes (triggers.js) asks for a tab to be shown.
on(EVENTS.showTab, tab => focusTab(tab));
// A dialog closed: the focus goes back where it was.
on(EVENTS.dialogClosed, () => restoreFocus());

/**
 * What stands in a workspace beside its terminals, or in their place (js/workspacetools.js: Git, To do, Notepad pages).
 * around: a workspace's content with them (null: it has no terminals); shown: it's on screen; focus: the keyboard goes to
 * the one in front; leave: the user went to a terminal; back: the user is in that one again.
 * @typedef {{ around: (ws: Workspace, content: HTMLElement | null, split: typeof splitElement) => HTMLElement | null,
 *   shown: (ws: Workspace) => void, focus: (ws: Workspace) => void, leave: (ws: Workspace) => void, back: (ws: Workspace, key: string) => void }} ToolPlaces
 */
/** @type {ToolPlaces} */
let tools = { around: (_, content) => content, shown() {}, focus() {}, leave() {}, back() {} };
/** @param {ToolPlaces} places */
export const setToolPlaces = places => { tools = places; };

const container = byId(WORKSPACE_ID);
/**
 * Draws a workspace with no terminals into its layer: js/emptyworkspace.js registers its page (it opens terminals, so
 * it sits above this module). It keeps what the layer shows when nothing changed, so a chip keeps the keys.
 * @type {(layer: HTMLElement, ws: Workspace) => void}
 */
let drawEmpty = layer => layer.replaceChildren();
/** What takes the keys on an empty workspace's page. */
let emptyFocus = '';

/**
 * Registers the empty workspace's page, and draws it in the workspaces empty now.
 * @param {(layer: HTMLElement, ws: Workspace) => void} draw
 * @param {string} focusSelector what takes the keys on it
 */
export function setEmptyPage(draw, focusSelector) {
  drawEmpty = draw;
  emptyFocus = focusSelector;
  for (const ws of [...state.workspaces, ...state.remoteSpaces]) if (!ws.root) renderWorkspace(ws);
}
const dockGuideTemplate = /** @type {HTMLTemplateElement} */ (byId('dock-guide'));
// The compass's corner cell drops the pane into a window of its own: the same icon as its menu entry.
find(dockGuideTemplate.content, '[data-zone="window"]').innerHTML = ICONS.detach;
const dropPreview = byId('drop-preview');
const dragGhost = byId('drag-ghost');
/** @type {Map<string, HTMLElement>} */
const layers = new Map(); // workspace id -> layer element
stopLeaving(container);

export const focusedTab = () => {
  const ws = activeWs();
  return ws ? state.tabs.get(/** @type {string} */ (ws.focusId)) ?? null : null;
};

/** Whether a page covers the active workspace: Settings, a team run's or New workspace. */
export const isPageInFront = () => !!front;

/** Whether a page covers the active workspace, or Git, To do or a Notepad page stands in place of its terminals: its focused terminal is out of sight then. */
export const isCovered = () => isPageInFront() || toolCovers(activeWs());

/** @param {Workspace} ws */
function layerOf(ws) {
  let layer = layers.get(ws.id);
  if (!layer) {
    layer = document.createElement('div');
    layer.className = WS_LAYER;
    layer.dataset.ws = ws.id;
    container.append(layer);
    layers.set(ws.id, layer);
  }
  return layer;
}

// ---- Tabs ----

/**
 * Creates a tab's pane (header + terminal area). The terminal opens when the pane is first rendered.
 * @param {Tab} tab
 * @param {{ draggable?: boolean }} [options]
 */
export function createView(tab, { draggable = true } = {}) {
  const el = document.createElement('div');
  el.className = 'pane';
  el.dataset.tab = tab.id;
  const body = document.createElement('div');
  body.className = 'pane-body';
  tab.view = /** @type {TabView} */ (/** @type {unknown} */ ({ el, body, term: null, fit: null })); // its header comes next
  tab.view.header = headerBuilder(tab);
  el.append(tab.view.header, body);
  const status = statusBuilder(tab);
  if (status) {
    tab.view.status = status;
    el.append(status);
  }
  // A click in a field on the pane (its name being renamed) stays there: giving the terminal the keyboard would end
  // the edit, and a click there only moves the cursor. A right-click keeps the Compact and Minimal views' selected text
  // for the menu (xterm keeps its own selection).
  el.addEventListener('mousedown', e => {
    if (targetOf(e).closest('input')) return;
    if (opensMenu(e, mac)) keepingSelectionIn(el, () => focusTab(tab));
    else focusTab(tab);
  }, true);
  if (draggable) {
    wireDrag(tab, tab.view.header);
    wireOffGrip(tab, tab.view.header, () => focusTab(tab));
  }
}

/**
 * Opens a new tab in a workspace (the active one by default, created if there is none), next to its
 * focused tab. dir 'row' puts it to the right, 'column' below; with no dir, it splits along the longer side.
 * @param {NewTabOptions} [options]
 */
export function newTab({ profile = defaultProfile(), wsId = state.activeId, dir, name = null, tags = [], restore, cwd = null, command = null, note = null, tasks, virtual = null, env = null, team = undefined, briefed = false, setUp, reopened, worktree, behind = false } = {}) {
  const ws = /** @type {Workspace} */ (wsById(wsId) ?? activeWorkspace());
  // A fresh terminal starts with its profile's tags (an SSH host to production gets "prod").
  if (!restore && !tags.length) tags = state.profiles.find(p => p.id === profile)?.tags ?? [];
  for (const tag of tags) ensureTag(tag);
  const tab = /** @type {Tab} */ ({
    id: newId('t'), wsId: ws.id, profile, name, tags: [...tags], noHistory: !!virtual || !!team, attention: false, startedAt: Date.now(), view: null, note, ...(tasks?.length ? { tasks } : {}),
    startCwd: cwd, virtual, ...(env ? { env } : {}), ...(team ? { team } : {}), ...(briefed ? { briefed } : {}),
  });
  if (!restore) tab.compactView = openingView(tab);
  // Before its view starts its shell: a workspace whose agents get a worktree each holds the start for it.
  emit(EVENTS.placing, { tab, plain: !restore && !cwd && !command && !virtual && !team && !env && !setUp, reopened: reopened ?? null, asked: worktree ?? null });
  // A reopened terminal's output; a command from the API (termilly open), or the profile's own (Claude Code: claude).
  prepareStart(tab, { output: restore ?? null, command: command ?? (restore ? null : state.profiles.find(p => p.id === profile)?.startCommand ?? null) });
  setUp?.(tab);
  state.tabs.set(tab.id, tab);
  createView(tab);
  // Where it splits goes by the focused pane's size, which a move still under way would get wrong.
  if (ws.id === state.activeId) finishMoves();
  insertLeaf(ws, tab, dir);
  const stays = behind && isFocusView(ws) && !!shownInFocus(tabsOf(ws).filter(t => t !== tab), ws.focusId);
  if (!stays) ws.focusId = tab.id;
  moveLayout(layerOf(ws), () => renderWorkspace(ws));
  if (ws.id === state.activeId) {
    if (!stays) focusTab(tab);
    // Drawn anew, the terminal shown lost the keyboard; a page or a tool over it still has it, in the field the user is in.
    else if (!isCovered()) restoreFocus();
  }
  emit(EVENTS.workspaces);
  persist();
  // Opened now, not brought back from the last session (the Remote section counts it as recently used).
  if (!restore) emit(EVENTS.opened, tab);
  return tab;
}

/**
 * Creates a tab and its view without placing it in the workspace's tree (layouts.js builds the tree itself).
 * cwd, env and command come from a layout: its own start folder and variables, and a command typed at its first
 * prompt.
 * @param {CreateTabOptions} options
 */
export function createTab({ wsId, profile = defaultProfile(), name = null, tags = [], cwd = null, env = null, command = null, note = null }) {
  for (const tag of tags) ensureTag(tag);
  const tab = /** @type {Tab} */ ({
    id: newId('t'), wsId, profile, name, tags: [...tags], noHistory: false, attention: false, startedAt: Date.now(), view: null,
    startCwd: cwd, env, startCommand: command, note,
  });
  tab.compactView = openingView(tab);
  prepareStart(tab, { command: command ?? state.profiles.find(p => p.id === profile)?.startCommand ?? null });
  state.tabs.set(tab.id, tab);
  createView(tab);
  return tab;
}

/**
 * Makes a leaf a tab with another, shown: the two become a tab group, or it joins the other's group after its tab.
 * @param {Workspace} ws
 * @param {LeafNode} target
 * @param {LeafNode} leaf
 */
function joinAsTab(ws, target, leaf) {
  const group = groupOf(ws, target.tabId);
  if (group) {
    group.items.splice(group.items.findIndex(i => i.tabId === target.tabId) + 1, 0, leaf);
    group.active = leaf.tabId;
  } else {
    ws.root = replaceNode(ws.root, target, { kind: NODE.tabs, items: [target, leaf], active: leaf.tabId });
  }
}

/** Whether new terminals open as a tab with the one in use (Settings, Terminal, New terminals open). */
const opensAsTab = () => state.settings.terminal.newTerminals === SETTING_VALUES.newTerminals.tab;

/**
 * The terminal on screen a tab coming into a workspace becomes a tab with, when new terminals open as tabs: the one
 * in use, or the one its tabs show while it's set aside or in a window of its own. None when there is nothing on
 * screen to share a place with, when the tab coming in isn't on screen itself (a tab group shows one that is), and on
 * a team's page, which lays its members out itself: the tab goes beside, as it always did.
 * @param {Workspace} ws
 * @param {Tab} tab
 * @param {LeafNode} near
 * @returns {LeafNode | null}
 */
function tabPlaceFor(ws, tab, near) {
  if (!opensAsTab() || ws.team || isAway(tab)) return null;
  const onScreen = (/** @type {LeafNode | undefined} */ leaf) => (leaf && !isAway(state.tabs.get(leaf.tabId)) ? leaf : null);
  const group = groupOf(ws, near.tabId);
  return onScreen(near) ?? onScreen(group?.items.find(i => i.tabId === group.active)) ?? group?.items.find(onScreen) ?? null;
}

/**
 * Puts a tab's leaf into a workspace's tree, splitting the workspace's focused tab (or the tab group it's in), or
 * joining it as a tab when new terminals open that way and no side is asked for.
 * @param {Workspace} ws
 * @param {Tab} tab
 * @param {'row' | 'column'} [dir]
 */
function insertLeaf(ws, tab, dir) {
  /** @type {LeafNode} */
  const leaf = { kind: NODE.leaf, tabId: tab.id };
  const near = findLeaf(ws, /** @type {string} */ (ws.focusId)) ?? [...leaves(ws.root)].pop();
  if (!near) {
    // An empty workspace, or one with only the change preview left in it.
    ws.root = ws.root ? { kind: NODE.split, dir: SPLIT.row, ratio: SPLIT_EVEN, a: leaf, b: ws.root } : leaf;
    return;
  }
  // No side asked for, and new terminals open as tabs (Settings, Terminal): a tab with the one in use, after it.
  const shown = dir ? null : tabPlaceFor(ws, tab, near);
  if (shown) {
    joinAsTab(ws, shown, leaf);
    return;
  }
  const anchor = groupOf(ws, near.tabId) ?? near;
  if (!dir) {
    const r = state.tabs.get(near.tabId)?.view?.el.getBoundingClientRect();
    dir = !r || r.width >= r.height * WIDE_FOR_TERMINAL ? SPLIT.row : SPLIT.column;
  }
  ws.root = replaceNode(ws.root, anchor, { kind: NODE.split, dir, ratio: SPLIT_EVEN, a: anchor, b: leaf });
}

/**
 * Splits the focused tab, with the same shell unless a profile is given.
 * @param {'row' | 'column'} [dir]
 * @param {string} [profile]
 */
export function splitFocused(dir, profile) {
  const current = focusedTab();
  newTab({ profile: profile ?? current?.profile ?? defaultProfile(), dir });
}

/**
 * Closes a tab: records it as a closed session (unless it opted out), then kills its shell.
 * @param {Tab} tab
 * @param {boolean} [wholeWorkspace]
 */
export function closeTab(tab, wholeWorkspace = false) {
  if (!state.tabs.has(tab.id)) return;
  // Its window goes with it (one still opening too); the pane isn't wanted back.
  tab.detached = false;
  keepScroll(tab);
  closeWindow(windowKey(tab), { quiet: true });
  const ws = wsById(tab.wsId);
  if (!ws) {
    // The scratch terminal (scratch.js): no workspace, no history.
    disposeTerminal(tab);
    tab.view?.el.remove();
    state.tabs.delete(tab.id);
    emit(EVENTS.tabClosed, tab);
    emit(EVENTS.scratchClosed);
    restoreFocus();
    return;
  }
  // A team member's terminal is its run's: it leaves no entry in closed terminals' history.
  if (!tab.team) recordHistory(tab, !wholeWorkspace);
  const leaving = wholeWorkspace ? null : leavingOf(layerOf(ws), tab);
  // Off the page and back on it, what it shows would be at its top.
  const scrolled = leaving && tab.view ? scrolledIn(tab.view.el) : [];
  const sibling = detachLeaf(ws, tab.id);
  dropLonePreview(ws);
  if (leaving) endTerminal(tab);
  else disposeTerminal(tab);
  tab.view?.el.remove();
  state.tabs.delete(tab.id);
  // After it's gone from the list, so what listens (its notifications, questions, schedule runs, Compact view) doesn't
  // take it back in.
  emit(EVENTS.tabClosed, tab);
  if (ws.focusId === tab.id) ws.focusId = startedIt(ws, tab) ?? (sibling ? shownIn(sibling) ?? firstShown(ws)?.id ?? null : null);
  // Closing the entire workspace drops its layer and chooses the next focus once.
  if (wholeWorkspace) return;
  moveLayout(layerOf(ws), () => renderWorkspace(ws), leaving?.wait);
  leaving?.play(() => disposeView(tab));
  rescroll(scrolled);
  focusNext(ws);
  emit(EVENTS.workspaces);
  persist();
}

/**
 * A terminal went from its workspace: the one that takes its place gets the focus, unless the user is in Git, To do or a
 * Notepad page there.
 * @param {Workspace} ws
 */
function focusNext(ws) {
  if (ws.id !== state.activeId) return;
  const next = state.tabs.get(ws.focusId ?? '');
  if (next && !frontTool(ws)) focusTab(next); else restoreFocus();
}

/**
 * The terminal a part of the layout puts in focus: its shown one (a group's tab), else its first, that isn't set aside.
 * @param {LayoutNode} node
 */
function shownIn(node) {
  const first = firstTabOf(node);
  if (first && !state.tabs.get(first)?.setAside) return first;
  return [...leaves(node)].find(leaf => !state.tabs.get(leaf.tabId)?.setAside)?.tabId ?? null;
}

/** In Focus, the terminal that started this one: the focus goes back to it. @param {Workspace} ws @param {Tab} tab */
const startedIt = (ws, tab) => (isFocusView(ws) ? backFrom(tabsOf(ws), tab) : null);

/** @param {Tab} tab @param {boolean} notify */
function recordHistory(tab, notify) {
  const ws = wsById(tab.wsId);
  const keepsOutput = !tab.noHistory && !!state.settings.session.saveOutput;
  // An agent's screen isn't saved (js/agentoutput.js); what its shell showed before it started is, as earlier output.
  const lines = keepsOutput && savedWhenClosed(tab) ? closingLines(tab.view?.term, state.settings.terminal.scrollback) : [];
  // Its earlier output (js/earlier.js) stays with the entry; when output isn't kept, it goes.
  if (!keepsOutput) send(PAGE.earlierDelete, { id: tab.id });
  send(PAGE.historyAdd, {
    entry: {
      id: newId('h'),
      name: tabTitle(tab),
      customName: tab.name,
      profile: tab.profile,
      tags: tab.tags,
      note: tab.note ?? null,
      tasks: tab.tasks,
      cost: tab.cost?.usd ?? tab.claude?.usage?.estimatedUsd ?? null,
      wsId: ws?.id,
      wsName: ws?.name,
      cwd: ws?.cwd ?? null,
      startedAt: tab.startedAt,
      closedAt: Date.now(),
      closedBy: tab.closedBy ?? null,
      noHistory: !keepsOutput,
      lines,
      earlier: keepsOutput ? tab.id : null,
      // Reopening it resumes its agent's conversation (palette.js reopen), in its worktree while that's there.
      ...closedAgentSessionOf(tab),
      worktree: savedWorktreeOf(tab),
      startedBy: startedByOf(tab),
      terminals: terminalsOf(tab),
      ended: endedAs(tab, workSeen(tab)),
    },
  });
  if (notify) emit(EVENTS.history);
}

/**
 * Moves a tab to another workspace; its shell keeps running.
 * @param {Tab} tab
 * @param {string} targetWsId
 * @param {{ follow?: boolean }} [options] follow: that workspace is shown too (by default)
 */
export function moveTab(tab, targetWsId, { follow = true } = {}) {
  const from = /** @type {Workspace} */ (wsById(tab.wsId));
  const to = wsById(targetWsId);
  if (!to || from === to) return;
  // A team member stays in its run's workspaces; nothing else goes into them.
  if ((tab.team || to.team) && to.team?.run !== tab.team?.run) return;
  const sibling = detachLeaf(from, tab.id);
  dropLonePreview(from);
  if (from.focusId === tab.id) from.focusId = sibling ? shownIn(sibling) ?? firstShown(from)?.id ?? null : null;
  tab.wsId = to.id;
  tab.peeked = undefined;
  insertLeaf(to, tab);
  to.focusId = tab.id;
  renderWorkspace(from);
  renderWorkspace(to);
  // A team member shown or hidden on the run's page stays out of the sidebar's workspaces (js/teamterminals.js).
  if (follow) switchWorkspace(to.id);
  persist();
}

// ---- Terminals in windows of their own (js/windows.js) ----

/** @param {Tab} tab */
const windowKey = tab => `${TAB_WINDOW}${tab.id}`;
/** A pane title bar's name, which a double click renames (js/rename.js). */
export const PANE_NAME = '.pane-name';
/** A terminal's pane (its view's element). */
const PANE = '.pane';

/** The menu entries that detach a terminal and bring it back (js/tabmenu.js). */
export const DETACH_LABEL = 'Detach to a window';
export const ATTACH_LABEL = 'Back to the workspace';

/**
 * Moves a terminal into a window of its own. It stays where it is until the window is ready; then its place in the
 * layout is kept (the layout is drawn without it), and closing the window puts it back there.
 * @param {Tab} tab
 * @param {{ x: number, y: number }} [at] where on the screen it opens (a drag's drop), else over where the pane is
 * @param {{ x: number, y: number }} [place] exactly where its picture was let go (its top left corner): it opens there,
 *   and the picture goes once it shows (js/windows.js)
 */
export function detachTab(tab, at, place) {
  const ws = wsById(tab.wsId);
  if (!ws || !tab.view || tab.detached) return;
  const { el } = tab.view;
  // Moved to another page its scroll is lost, the terminal's and its agent view's, as a hidden one's (restoreScroll).
  keepScroll(tab);
  detach(windowKey(tab), {
    // It remembers its place: it opens there again (after a restart too, reopenWindows).
    el, title: tabTitle(tab), at, place, remember: true, onClosed: () => attachTab(tab), onResize: scheduleFit, onMoved: () => moved(tab),
    // Its title bar is the window's; Close there closes the terminal, and its name keeps its double click (rename).
    header: tab.view.header, close: () => closer(tab), keepDoubleClick: PANE_NAME,
    // Linux: its icon and name are dragged back into the main window (the system's drag and drop).
    dragHandle: systemDrag ? DRAG_HANDLE : undefined,
    onDragged: (x, y, dropped) => dragBack(tab, x, y, dropped),
  });
}

/**
 * At start: the terminals that were in windows of their own when Termilly closed open in them again, where they were.
 */
export function reopenWindows() {
  for (const tab of state.tabs.values()) {
    if (!tab.windowed) continue;
    delete tab.windowed;
    detachTab(tab);
  }
}

/**
 * A terminal now in its own window: the layout it left is drawn without it.
 * @param {Tab} tab
 */
function moved(tab) {
  const ws = wsById(tab.wsId);
  const view = /** @type {TabView} */ (tab.view);
  tab.detached = true;
  tab.peeked = undefined;
  takeBackHeader(tab);
  view.el.classList.remove(TAB_HIDDEN);
  rehome(tab);
  restoreScroll(tab);
  view.term?.focus();
  if (!ws) return;
  // The workspace's focus moves to a terminal still in it.
  if (ws.focusId === tab.id) ws.focusId = startedIt(ws, tab) ?? tabsOf(ws).find(t => !t.detached)?.id ?? null;
  renderWorkspace(ws);
  emit(EVENTS.tab, tab);
  emit(EVENTS.workspaces);
  persist(); // in a window of its own after a restart too
}

/**
 * A detached terminal back in its workspace, where it was (its window closed, or Back to the workspace).
 * @param {Tab} tab
 */
export function attachTab(tab) {
  if (!tab.detached) return;
  tab.detached = false;
  keepScroll(tab);
  closeWindow(windowKey(tab), { quiet: true });
  persist();
  const ws = wsById(tab.wsId);
  if (!ws || !state.tabs.has(tab.id)) return;
  renderWorkspace(ws);
  rehome(tab);
  restoreScroll(tab);
  emit(EVENTS.tab, tab);
  emit(EVENTS.workspaces);
  if (ws.id === state.activeId) focusTab(tab); else ws.focusId = tab.id;
}

/**
 * A terminal moved into another window (its own, or the main one again): its terminal told so, fitted, and drawn
 * again. Else it keeps watching whether it's on screen from the window it left (WebKitGTK's says it isn't, so it stays
 * paused), and what it drew is gone with the move: blank until its next output. Its GPU drawing follows it too
 * (js/gpu.js).
 *
 * Told the way open() tells an open terminal, not by open() itself: the image add-on hooks open() and wraps the
 * renderer switch each time it runs, and wrapped twice the switch calls itself. The next switch (GPU drawing dropped
 * or taken) then failed half done, and the terminal drew nothing, for good.
 * @param {Tab} tab
 */
function rehome(tab) {
  const view = /** @type {TabView} */ (tab.view);
  const { term } = view;
  if (!term) return;
  const browser = term._core?._coreBrowserService;
  const win = view.body.ownerDocument.defaultView;
  if (browser && win && browser.window !== win) browser.window = win;
  followGpu(tab);
  scheduleFit();
  requestAnimationFrame(() => term.refresh(0, term.rows - 1));
  emit(EVENTS.layerShown);
}

/**
 * What a workspace shows while all its terminals are away (in windows of their own, or set aside): its layout as
 * outlines, each terminal's place in it (js/awaylayout.js).
 * @param {LayoutNode} root
 */
const allAway = root => awayLayout(root, {
  split: (node, a, b) => splitElement(node, a, b, new Set()),
  toFront: focusDetached,
  putBack: tab => (tab.setAside ? bringBack(tab) : attachTab(tab)),
  backLabel: ATTACH_LABEL,
});

// ---- Hide (set aside) ----

/** The menu entry that hides a terminal, and the pane's button for it (js/tabmenu.js, js/header.js). */
export const SET_ASIDE_LABEL = 'Hide';
export const SET_ASIDE_TITLE = 'Hide: out of the layout, still in the workspace’s list, dimmed. Click it there to show it';

/**
 * Sets a terminal aside: out of its workspace's layout (it keeps its place there), listed under the workspace until
 * it's brought back. A shell keeps running; an agent ends once it's idle, keeping its session, to resume when the
 * terminal comes back (hibernate.js).
 * @param {Tab} tab
 */
export function setAsideTab(tab) {
  const ws = wsById(tab.wsId);
  if (!ws || tab.setAside || !state.tabs.has(tab.id)) return;
  if (tab.detached) {
    // Out of its window first: set aside, it's in none.
    tab.detached = false;
    closeWindow(windowKey(tab), { quiet: true });
  }
  keepScroll(tab);
  tab.setAside = Date.now();
  tab.peeked = undefined;
  if (ws.focusId === tab.id) ws.focusId = startedIt(ws, tab) ?? tabsOf(ws).find(t => !isAway(t))?.id ?? null;
  moveLayout(layerOf(ws), () => renderWorkspace(ws));
  focusNext(ws);
  restAside(tab);
  emit(EVENTS.tab, tab);
  emit(EVENTS.workspaces);
  persist();
}

/**
 * Puts a set-aside terminal back in its workspace's layout, where it was; its agent resumes when it's focused (wake).
 * @param {Tab} tab
 * @param {boolean} [focus] focus it too (false while bringing several back)
 * @param {boolean} [peek] in Focus, only while the user is in it (hidePeeked), so Tiles stays as it was
 */
export function bringBack(tab, focus = true, peek = false) {
  const ws = wsById(tab.wsId);
  if (!tab.setAside || !ws) return;
  tab.setAside = undefined;
  if (peek && isFocusView(ws)) tab.peeked = true;
  moveLayout(layerOf(ws), () => renderWorkspace(ws));
  rehome(tab);
  restoreScroll(tab);
  emit(EVENTS.tab, tab);
  emit(EVENTS.workspaces);
  persist();
  if (focus) focusTab(tab);
  restoreScroll(tab);
}

/**
 * Hides again the terminals Focus showed only while the user was in them.
 * @param {Workspace} ws
 * @param {string | null} except the one the user is in now
 */
function hidePeeked(ws, except) {
  for (const tab of tabsOf(ws)) {
    if (!tab.peeked || tab.id === except) continue;
    keepScroll(tab);
    tab.peeked = undefined;
    tab.setAside = Date.now();
    tab.view?.el.remove();
    restAside(tab);
    emit(EVENTS.tab, tab);
  }
}

/**
 * Shows a workspace in one of its views (WORKSPACE_VIEW). Its layout isn't touched: back in Tiles it's as it was. Agentic
 * starts at the chat, not at an agent it started.
 * @param {Workspace | null | undefined} ws
 * @param {string} view
 */
export function setWorkspaceView(ws, view) {
  if (!ws || ws.team || viewOf(ws) === view) return;
  const tiles = view === WORKSPACE_VIEW.tiles;
  if (tiles) {
    const at = state.tabs.get(ws.focusId ?? '');
    if (at?.peeked) ws.focusId = startedIt(ws, at);
    hidePeeked(ws, null);
    if (!ws.focusId || state.tabs.get(ws.focusId)?.setAside) ws.focusId = tabsOf(ws).find(t => !isAway(t))?.id ?? null;
  }
  if (view === WORKSPACE_VIEW.agentic) ws.focusId = familyInFront(tabsOf(ws).filter(t => !isAway(t)), ws.focusId)?.tab.id ?? ws.focusId;
  ws.view = tiles ? undefined : view;
  if (ws.id === state.activeId) seeOnScreen(ws);
  renderWorkspace(ws);
  emit(EVENTS.workspaces);
  persist();
  focusNext(ws);
}

/**
 * In Focus, back to what was shown after a terminal opened that the user didn't open: it waits in the strip.
 * @param {Workspace} ws
 * @param {string | null} id
 * @param {string} [tool] the key of the tool the user was in, if not in a terminal
 */
export function goBackTo(ws, id, tool) {
  if (tool) {
    ws.focusId = id;
    if (id && isFocusView(ws)) showInFocus(ws);
    return tools.back(ws, tool);
  }
  const tab = state.tabs.get(id ?? '');
  if (!tab || ws.focusId === id) return;
  if (ws.id === state.activeId) return focusTab(tab);
  ws.focusId = tab.id;
  showInFocus(ws);
}

/**
 * Where each set-aside terminal was scrolled to: a marker on the top line it showed (it moves with the lines as
 * output comes and old lines go), or null when it was at the bottom, where it goes back to whatever came meanwhile.
 * @type {WeakMap<Tab, { line: number, isDisposed: boolean, dispose(): void } | null>}
 */
const asideScroll = new WeakMap();
/** And where what scrolls in its pane was (its agent view's feed). */
/** @type {WeakMap<Tab, Array<() => void>>} */
const asideScrolled = new WeakMap();

/**
 * Notes where a terminal is scrolled to as it's set aside or moves to another window: off the page, its scroll is lost.
 * @param {Tab} tab
 */
function keepScroll(tab) {
  if (tab.view) asideScrolled.set(tab, scrolledIn(tab.view.el));
  const term = tab.view?.term;
  if (!term) return;
  const b = term.buffer.active;
  asideScroll.set(tab, b.viewportY >= b.baseY ? null : term.registerMarker(b.viewportY - (b.baseY + b.cursorY)) ?? null);
}

/**
 * Scrolls a terminal brought back to where it was, once it's drawn on the page again.
 * @param {Tab} tab
 */
function restoreScroll(tab) {
  rescroll(asideScrolled.get(tab) ?? []);
  asideScrolled.delete(tab);
  if (!asideScroll.has(tab)) return;
  const marker = asideScroll.get(tab);
  asideScroll.delete(tab);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const term = tab.view?.term;
    if (term && !tab.setAside) {
      if (!marker || marker.isDisposed) term.scrollToBottom(); else term.scrollToLine(marker.line);
    }
    marker?.dispose();
  }));
}

// ---- Focus and workspaces ----

/**
 * Focuses a terminal in a window of its own: that window comes to the front, and the workspace keeps its own focused
 * terminal.
 * @param {Tab} tab
 */
function focusDetached(tab) {
  markSeen(tab);
  wake(tab);
  focusWindow(windowKey(tab));
  tab.view?.term?.focus();
  if (tab.attention) {
    tab.attention = false;
    emit(EVENTS.tab, tab);
  }
}

/**
 * A team member's terminal is on its run's page, never in a workspace: going to it goes there (js/teampage.js).
 * @param {Workspace} ws
 * @param {Tab} tab
 */
function focusTeamTab(ws, tab) {
  ws.focusId = tab.id;
  markSeen(tab);
  for (const t of tabsOf(ws)) t.view?.el.classList.toggle('focused', t === tab);
  emit(EVENTS.teamTab, tab);
  tab.view?.term?.focus();
}

/**
 * Shows a terminal that shares its place with others: its tab in a tab group, or the one Focus shows.
 * @param {Workspace} ws
 * @param {Tab} tab
 */
function showOnTop(ws, tab) {
  if (isFocusView(ws)) {
    showInFocus(ws);
    // Once what's under way is done: a terminal that opens takes the focus for a moment before it goes back.
    queueMicrotask(() => { if (isFocusView(ws)) hidePeeked(ws, ws.focusId); });
    return;
  }
  const group = groupOf(ws, tab.id);
  if (!group || group.active === tab.id) return;
  group.active = tab.id;
  showGroupTab(group);
  persist();
}

/**
 * Focuses a tab, switching to its workspace if needed. Looking at a tab clears its attention dot.
 * @param {Tab | null | undefined} tab
 */
export function focusTab(tab) {
  if (!tab || !state.tabs.has(tab.id)) return;
  // Set aside: going to it brings it back (the sidebar's list, the palette, a notification).
  if (tab.setAside) {
    bringBack(tab, true, true);
    return;
  }
  // Still waiting to open after a start: it opens now, ahead of the others.
  if (isHeld(tab) && tab.view && !tab.view.term) openTerminal(tab);
  const ws = wsById(tab.wsId);
  if (!ws) {
    // The scratch terminal (scratch.js) belongs to no workspace.
    markSeen(tab);
    tab.view?.term?.focus();
    return;
  }
  if (tab.detached) {
    focusDetached(tab);
    return;
  }
  if (ws.team) return focusTeamTab(ws, tab);
  front?.leave();
  tools.leave(ws);
  const wsChanged = ws.id !== state.activeId;
  const focusChanged = ws.focusId !== tab.id;
  ws.focusId = tab.id;
  markSeen(tab);
  wake(tab);
  if (wsChanged) {
    switchWorkspace(ws.id);
    return;
  }
  for (const t of tabsOf(ws)) t.view?.el.classList.toggle('focused', t === tab);
  showOnTop(ws, tab);
  tab.view?.term?.focus();
  if (tab.attention) {
    tab.attention = false;
    emit(EVENTS.tab, tab);
  }
  if (focusChanged) {
    emit(EVENTS.focus, tab);
    persist();
  }
}

/**
 * A workspace's terminals on screen have had their new output seen, not just the focused one: not one set aside or in a
 * window of its own, nor a group's tab that isn't the one it shows, nor one Focus isn't showing.
 * @param {Workspace} ws
 */
function seeOnScreen(ws) {
  if (toolCovers(ws)) return;
  const onTop = (/** @type {Tab} */ t) => (isFocusView(ws) ? ws.focusId : groupOf(ws, t.id)?.active ?? t.id) === t.id;
  for (const shown of tabsOf(ws).filter(t => t.attention && !isAway(t) && onTop(t))) {
    shown.attention = false;
    emit(EVENTS.tab, shown);
  }
}

/** @param {string} id */
export function switchWorkspace(id) {
  const ws = wsById(id);
  // A team run's terminals are shown on its page, never as a workspace (js/teampage.js).
  if (!ws || ws.team) return;
  // Nothing fades away from under a page that covered it: the workspace left wasn't in sight. Nor with the animation off.
  const animated = !front && animatesSwitch();
  front?.leave();
  state.activeId = id;
  seeOnScreen(ws);
  bringToFront(layers, id, animated);
  emit(EVENTS.workspaces);
  emit(EVENTS.layerShown);
  persist();
  scheduleFit();
  tools.shown(ws);
  const tab = state.tabs.get(/** @type {string} */ (ws.focusId)) ?? firstShown(ws);
  if (frontTool(ws)) {
    if (tab) emit(EVENTS.focus, tab);
    restoreFocus();
  } else if (tab) {
    ws.focusId = tab.id;
    focusTab(tab);
    // The terminal in focus is another one now, though it's the one this workspace had (focusTab only tells when
    // that changes): the Files panel follows it.
    emit(EVENTS.focus, tab);
  } else {
    restoreFocus();
  }
}

/**
 * What covers the terminals' area in place of the active workspace (an agent team run's page, js/teampage.js), if
 * anything: the focus goes back to it, and going to a workspace or one of its terminals leaves it.
 * @type {{ focus: () => void, leave: () => void } | null}
 */
let front = null;

/**
 * Puts a page in front of the active workspace, or takes it away (null). Another page there leaves first.
 * @param {{ focus: () => void, leave: () => void } | null} page
 */
export function setFront(page) {
  if (page && page !== front) front?.leave();
  front = page;
  byId(WORKSPACE_ID).classList.toggle(PAGE_IN_FRONT, !!page);
}

/**
 * Takes a page away from in front of the active workspace, unless another one has taken its place.
 * @param {NonNullable<typeof front>} page
 */
export function takeAway(page) {
  if (front === page) setFront(null);
}

/** Gives keyboard focus back to where it belongs: the page in front, the focused terminal, or an empty workspace's page. */
export function restoreFocus() {
  if (front) return front.focus();
  const tab = focusedTab();
  const ws = activeWs();
  if (ws && frontTool(ws)) tools.focus(ws);
  else if (tab?.view?.term) tab.view.term.focus();
  else if (ws && emptyFocus) /** @type {HTMLElement | null} */ (layerOf(ws).querySelector(emptyFocus))?.focus();
  else {
    // Show the no-workspaces state now (the sidebar would on its next frame) so its button can take focus.
    document.body.classList.add(NO_WORKSPACES);
    /** @type {HTMLElement | null} */ (document.querySelector('#no-workspaces button'))?.focus();
  }
}

/** What may be scrolled in a pane: anything (an agent view's feed, a card's context, the change preview). */
const SCROLLERS = '*';

/**
 * The elements under one that are scrolled, each with what puts back what it shows: an element off the page loses its
 * scroll, and laid out at another width its lines wrap again, so it's noted before the layout is drawn again (or a
 * terminal set aside) and shown again after, the same row at its top or its end (keepElementScroll).
 * @param {Element} root
 * @returns {Array<() => void>}
 */
function scrolledIn(root) {
  /** @type {Array<() => void>} */
  const found = [];
  for (const el of root.querySelectorAll(SCROLLERS)) {
    const restore = keepElementScroll(el);
    if (restore) found.push(restore);
  }
  return found;
}

/**
 * Shows again what the elements showed, those on the page again.
 * @param {Array<() => void>} scrolled
 */
function rescroll(scrolled) {
  for (const restore of scrolled) restore();
}

/** What the workspace shows with no terminal in it: its own page, or the one for no workspaces. */
export function emptyPlace() {
  const ws = activeWs();
  return ws ? layerOf(ws) : byId('no-workspaces');
}

// ---- Rendering ----

export function renderAll() {
  for (const ws of [...state.workspaces, ...state.remoteSpaces, ...state.teamSpaces]) renderWorkspace(ws);
  for (const [wsId, layer] of layers) {
    if (!wsById(wsId)) {
      layer.remove();
      layers.delete(wsId);
    }
  }
  for (const [wsId, layer] of layers) layer.classList.toggle(ACTIVE_LAYER, wsId === state.activeId);
}

/** @param {Workspace} ws */
export function renderWorkspace(ws) {
  // Drawn anew from the layout as it is: boxes still moving into their places from a change before get there now.
  if (ws.id === state.activeId) finishMoves();
  const layer = layerOf(ws);
  layer.classList.toggle(ACTIVE_LAYER, ws.id === state.activeId);
  if (!ws.root && !toolsFill(ws)) {
    drawEmpty(layer, ws);
    return;
  }
  for (const tab of tabsOf(ws)) if (!tab.view) createView(tab);
  // Every tab has its view from here on (made just above).
  for (const tab of tabsOf(ws)) {
    /** @type {TabView} */ (tab.view).el.classList.remove(TAB_HIDDEN);
    takeBackHeader(tab);
  }
  drawing = ws;
  // Taken off the page and put back, everything in the panes that scrolls (an agent view's feed) would be at its top.
  const scrolled = scrolledIn(layer);
  const typing = typingInTool(layer);
  const terminals = ws.root ? (isFocusView(ws) ? renderFocus(ws) : renderNode(ws.root)) ?? allAway(ws.root) : null;
  layer.replaceChildren(...[tools.around(ws, terminals, splitElement)].filter(el => !!el));
  rescroll(scrolled);
  drawing = null;
  for (const tab of tabsOf(ws)) {
    /** @type {TabView} */ (tab.view).el.classList.toggle('focused', tab.id === ws.focusId && !frontTool(ws));
    // One set aside opens once it's brought back: it isn't on the page to be measured.
    if (tab.setAside) continue;
    if (!(/** @type {TabView} */ (tab.view).term) && (opensFirst(ws, tab) || !holdBack(tab))) openTerminal(tab);
  }
  if (ws.id === state.activeId) tools.shown(ws);
  typing?.focus({ preventScroll: true });
  scheduleFit();
  emit(EVENTS.layerShown);
}

/**
 * What has the keyboard in a workspace's tool: drawn again, it would lose it (an agent opening a terminal while the user
 * types in a Notepad page).
 * @param {HTMLElement} layer
 */
function typingInTool(layer) {
  const at = /** @type {HTMLElement | null} */ (layer.ownerDocument.activeElement);
  return at?.closest?.(`.${TOOL_PANE}`) && layer.contains(at) ? at : null;
}

/** Shows a workspace on the tool that's in front in it, and gives that the keyboard. @param {Workspace} ws */
export function showTool(ws) {
  if (ws.id !== state.activeId) return switchWorkspace(ws.id);
  front?.leave();
  restoreFocus();
}

/**
 * Whether a terminal opens before the page shows at start, while the others wait (holdBack): the one in focus, and one
 * going back into a window of its own.
 * @param {Workspace} ws
 * @param {Tab} tab
 */
const opensFirst = (ws, tab) => !!tab.windowed || (ws.id === state.activeId && ws.focusId === tab.id);

/**
 * A title bar lent to a group's tab goes back to the top of its pane.
 * @param {Tab} tab
 */
function takeBackHeader(tab) {
  const { el, header } = /** @type {TabView} */ (tab.view);
  if (header && header.parentElement !== el) el.prepend(header);
}

/**
 * A terminal moved into another window's document (shown on a run's page while that's in a window of its own): told so.
 * @param {Tab} tab
 */
export const rehomeTab = tab => rehome(tab);

/**
 * Lends a workspace's terminals to another place on the page, or a window of its own (an agent team run's, in the
 * run's page: js/teampage.js): its layer goes there, drawn as before, and its terminals are told where they are now.
 * @param {Workspace} ws
 * @param {HTMLElement} place
 */
export function lendLayer(ws, place) {
  const layer = layerOf(ws);
  // Already there, in the same window: nothing to do (drawn again, its terminals would flicker and lose the caret).
  if (layer.parentElement === place && lentTo.get(layer) === place.ownerDocument) return;
  lentTo.set(layer, place.ownerDocument);
  if (layer.parentElement !== place) place.append(layer);
  renderWorkspace(ws);
  for (const tab of tabsOf(ws)) rehome(tab);
}

/** The window (its document) each lent layer was last put in, so a move into another window tells its terminals. */
const lentTo = new WeakMap();


/**
 * Removes a workspace's layer (its tabs must already be closed or moved).
 * @param {string} wsId
 */
export function dropLayer(wsId) {
  layers.get(wsId)?.remove();
  layers.delete(wsId);
}

// ---- The change preview's pane (js/preview.js) ----

/** @type {(ws: Workspace | null) => HTMLElement} */
let previewElement = () => document.createElement('div');
/** The workspace renderWorkspace draws: each workspace has its own preview pane, and only one shows it. */
/** @type {Workspace | null} */
let drawing = null;

/**
 * preview.js hands over its element this way, so the two modules don't import each other. It's given the
 * workspace drawn.
 * @param {(ws: Workspace | null) => HTMLElement} fn
 */
export function setPreviewRenderer(fn) {
  previewElement = fn;
}

/**
 * Puts the change preview's pane beside a terminal, in a split along the longer side.
 * @param {Workspace} ws
 * @param {string} tabId
 */
export function insertPreview(ws, tabId) {
  const anchor = findLeaf(ws, tabId) ?? [...leaves(ws.root)].pop();
  if (!anchor) return false;
  const r = state.tabs.get(anchor.tabId)?.view?.el.getBoundingClientRect();
  const dir = !r || r.width >= r.height * WIDE_FOR_PREVIEW ? SPLIT.row : SPLIT.column;
  ws.root = replaceNode(ws.root, anchor,
    { kind: NODE.split, dir, ratio: SPLIT_EVEN, a: anchor, b: { kind: NODE.preview } });
  renderWorkspace(ws);
  return true;
}

/**
 * Takes the change preview's pane out of a workspace.
 * @param {Workspace} ws
 */
export function removePreview(ws) {
  if (!findPreview(ws.root)) return;
  ws.root = withoutPreview(ws.root);
  renderWorkspace(ws);
}

/**
 * A workspace whose last terminal went has nothing for the preview to sit beside: it goes too.
 * @param {Workspace} ws
 */
function dropLonePreview(ws) {
  if (ws.root && !leaves(ws.root).next().value) {
    ws.root = null;
    emit(EVENTS.previewDropped, ws);
  }
}

/**
 * A part of the layout; null when every terminal in it is in a window of its own (it's drawn without them, and a
 * split with one side gone is just its other side).
 * @param {LayoutNode} node
 * @returns {HTMLElement | null}
 */
function renderNode(node) {
  if (node.kind === NODE.leaf) {
    const tab = /** @type {Tab} */ (state.tabs.get(node.tabId));
    return isAway(tab) ? null : /** @type {TabView} */ (tab.view).el;
  }
  if (node.kind === NODE.preview) return previewElement(drawing);
  if (node.kind === NODE.tabs) return renderGroup(node);
  const a = renderNode(node.a);
  const b = renderNode(node.b);
  if (!a || !b) return a ?? b;
  return splitElement(node, a, b, new Set([...leaves(node)].map(leaf => leaf.tabId)));
}

/** How the change preview shares a workspace's room with Focus; not saved. @type {WeakMap<Workspace, SplitShare>} */
const focusShares = new WeakMap();

/**
 * A workspace in Focus: its terminals on top of each other, with the change preview beside them while that's open.
 * @param {Workspace} ws
 * @returns {HTMLElement | null}
 */
function renderFocus(ws) {
  const shown = focusLayer(ws);
  const preview = findPreview(ws.root) ? previewElement(ws) : null;
  if (!shown || !preview) return shown ?? preview;
  const share = focusShares.get(ws) ?? { dir: SPLIT.row, ratio: SPLIT_EVEN };
  focusShares.set(ws, share);
  return splitElement(share, shown, preview, new Set(tabsOf(ws).map(t => t.id)));
}

/** @typedef {{ dir: string, ratio: number }} SplitShare */

/**
 * Two parts side by side, or one over the other, with a divider that shares the room between them.
 * @param {SplitShare} node its ratio follows the divider
 * @param {HTMLElement} a
 * @param {HTMLElement} b
 * @param {Set<string>} affected the terminals in it, fitted as the divider moves
 */
function splitElement(node, a, b, affected) {
  const split = document.createElement('div');
  split.className = `split ${node.dir}`;
  const cellA = document.createElement('div');
  const cellB = document.createElement('div');
  cellA.className = cellB.className = 'cell';
  const setSizes = () => {
    cellA.style.flex = `${node.ratio} 1 0`;
    cellB.style.flex = `${1 - node.ratio} 1 0`;
  };
  setSizes();
  cellA.append(a);
  cellB.append(b);

  const divider = document.createElement('div');
  divider.className = 'divider';
  divider.addEventListener('pointerdown', e => {
    e.preventDefault();
    divider.classList.add('dragging');
    dragPointer(divider, e, ev => {
      const r = split.getBoundingClientRect();
      const ratio = node.dir === SPLIT.row ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
      const next = Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
      if (node.ratio === next) return;
      node.ratio = next;
      setSizes();
      fitSoon(affected);
    }, () => {
      divider.classList.remove('dragging');
      persist();
      restoreFocus();
    });
  });

  split.append(cellA, divider, cellB);
  return split;
}

// ---- Tab groups ----

/** @type {WeakMap<TabsNode, HTMLElement>} */
const groupElements = new WeakMap(); // a tabs node -> its element, while rendered

/**
 * A tab group: a strip with a tab per terminal over their panes. Every pane stays laid out at the group's size and
 * only the shown one is visible, so switching tabs never resizes a terminal.
 * @param {TabsNode} node
 */
function renderGroup(node) {
  // Its terminals in windows of their own aren't in it while they're away; the group shows another as its tab.
  const items = node.items.filter(item => !isAway(state.tabs.get(item.tabId)));
  if (!items.length) return null;
  if (!items.some(item => item.tabId === node.active)) node.active = items[0].tabId;
  const group = document.createElement('div');
  group.className = 'tab-group';
  const strip = document.createElement('div');
  strip.className = 'tab-strip';
  strip.setAttribute('role', TAB_LIST);
  const body = document.createElement('div');
  body.className = 'tab-group-body';
  for (const item of items) {
    const tab = /** @type {Tab} */ (state.tabs.get(item.tabId));
    strip.append(stripTab(tab));
    body.append(/** @type {TabView} */ (tab.view).el);
  }
  group.append(stripBar(strip), body);
  groupElements.set(node, group);
  showGroupTab(node);
  return group;
}

/**
 * The strip with a < and > button on either side, shown only when its tabs don't fit: each scrolls the strip by
 * most of its width. The mouse wheel scrolls it sideways too. A tab group's strip, and the Notepad's (js/notepad.js).
 * @param {HTMLElement} strip
 */
export function stripBar(strip) {
  const bar = document.createElement('div');
  bar.className = 'tab-strip-bar';
  /**
   * @param {string} dir
   * @param {string} icon
   * @param {string} label
   */
  const button = (dir, icon, label) => {
    const b = document.createElement('button');
    b.className = `strip-scroll ${dir}`;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = icon;
    b.addEventListener('click', () => strip.scrollBy({
      left: (dir === DIRECTION.left ? -1 : 1) * Math.max(STRIP_SCROLL_MIN_PX, strip.clientWidth * STRIP_SCROLL_SHARE),
      behavior: 'smooth',
    }));
    return b;
  };
  const left = button(DIRECTION.left, ICONS.chevronLeft, 'Scroll the tabs left');
  const right = button(DIRECTION.right, ICONS.chevronRight, 'Scroll the tabs right');
  const update = () => {
    const overflow = strip.scrollWidth > strip.clientWidth + 1;
    bar.classList.toggle('overflow', overflow);
    left.disabled = !overflow || strip.scrollLeft <= 0;
    right.disabled = !overflow || strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
  };
  strip.addEventListener('scroll', update, { passive: true });
  strip.addEventListener('wheel', e => {
    if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY;
  }, { passive: false });
  new ResizeObserver(update).observe(strip);
  // Tabs added or closed change whether they fit, as the strip's size does.
  new MutationObserver(() => requestAnimationFrame(update)).observe(strip, { childList: true });
  bar.append(left, strip, right);
  requestAnimationFrame(update);
  return bar;
}

/**
 * One tab in a group's strip: its shell's badge (Claude's mark while Claude Code runs there), its name, what it's doing
 * and a close button, kept up to date like the title bar. Drag it like a pane's title bar.
 * @param {Tab} tab
 */
function stripTab(tab) {
  const el = document.createElement('div');
  el.className = STRIP_TAB;
  el.dataset.tab = tab.id;
  el.setAttribute('role', 'tab');
  el.innerHTML = `<span class="strip-badge"></span><span class="strip-name"></span><span class="strip-activity"></span><button class="strip-close" title="Close terminal (Ctrl+Shift+W)">${ICONS.close}</button>`;
  find(el, '.strip-close').addEventListener('click', () => closer(tab));
  // A middle click closes the tab, as in a browser.
  onMiddleClick(el, () => closer(tab));
  el.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  wireDrag(tab, el);
  fullNameWhenCut(find(el, STRIP_NAME), el);
  updateStripTab(tab, el);
  return el;
}

/**
 * @param {Tab} tab
 * @param {HTMLElement} el
 */
function updateStripTab(tab, el) {
  find(el, STRIP_NAME).textContent = tabTitle(tab);
  const activity = activityOf(tab);
  if (activity) el.dataset.activity = activity.kind; else delete el.dataset.activity;
  // Only touched when they change, so a spinner isn't restarted by every update.
  const badge = find(el, '.strip-badge'), badgeHtml = tabBadgeHtml(tab);
  if (badge.dataset.html !== badgeHtml) { badge.dataset.html = badgeHtml; badge.innerHTML = badgeHtml; }
  const slot = find(el, '.strip-activity'), html = activityHtml(activity);
  if (slot.dataset.html !== html) { slot.dataset.html = html; slot.innerHTML = html; }
  el.classList.toggle(ATTENTION, !!tab.attention);
  // Production or staging (environments.js colours the pane): the tab gets the same colour for its title bar.
  const env = tab.view?.el.style.getPropertyValue(ENV_COLOR);
  el.classList.toggle(ENV_CLASS, !!env);
  if (env) el.style.setProperty(ENV_COLOR, env); else el.style.removeProperty(ENV_COLOR);
}

on(EVENTS.tab, tab => {
  if (tab.detached) setWindowTitle(windowKey(tab), tabTitle(tab));
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(`.strip-tab[data-tab="${tab.id}"]`))) {
    updateStripTab(tab, el);
  }
});
// Settings can change what the badge and the activity show (profile icons, Show activity).
on(EVENTS.settings, () => {
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(`.${STRIP_TAB}`))) {
    const tab = state.tabs.get(/** @type {string} */ (el.dataset.tab));
    if (tab) updateStripTab(tab, el);
  }
});

/**
 * Puts every terminal of a workspace in one tab group, in layout order, with the focused one shown. The change
 * preview's pane, if it's open, stays beside the group.
 * @param {Workspace | undefined} ws
 */
export function moveAllToTabs(ws) {
  const tabs = ws ? tabsOf(ws) : [];
  // Past this line there are terminals, so there is a workspace (the casts below say so).
  if (tabs.length < 2 || allInTabs(/** @type {Workspace} */ (ws))) return;
  const shown = state.tabs.has(/** @type {string} */ (/** @type {Workspace} */ (ws).focusId))
    ? /** @type {string} */ (/** @type {Workspace} */ (ws).focusId)
    : tabs[0].id;
  /** @type {TabsNode} */
  const group = { kind: NODE.tabs, items: tabs.map(t => ({ kind: NODE.leaf, tabId: t.id })), active: shown };
  /** @type {Workspace} */ (ws).root = findPreview(/** @type {Workspace} */ (ws).root)
    ? { kind: NODE.split, dir: SPLIT.row, ratio: SPLIT_EVEN, a: group, b: { kind: NODE.preview } }
    : group;
  /** @type {Workspace} */ (ws).focusId = shown;
  renderWorkspace(/** @type {Workspace} */ (ws));
  emit(EVENTS.workspaces);
  persist();
  if (/** @type {Workspace} */ (ws).id === state.activeId) focusTab(state.tabs.get(shown));
}

/**
 * Whether all of a workspace's terminals are already tabs of one group.
 * @param {Workspace} ws
 */
export const allInTabs = ws => {
  const group = groupOf(ws, /** @type {string} */ (tabsOf(ws)[0]?.id));
  return !!group && group.items.length === tabsOf(ws).length;
};

/**
 * Shows the next (1) or previous (-1) tab of the focused terminal's group. False when it isn't in one.
 * @param {number} step
 */
export function cycleGroupTab(step) {
  const ws = activeWs();
  const group = ws ? groupOf(ws, /** @type {string} */ (ws.focusId)) : null;
  if (!group) return false;
  // Those away (set aside, in a window of their own) aren't among its tabs now.
  const items = group.items.filter(i => !isAway(state.tabs.get(i.tabId)));
  const at = items.findIndex(i => i.tabId === group.active);
  if (!items.length) return false;
  focusTab(state.tabs.get(items[(at + step + items.length) % items.length].tabId));
  return true;
}

/**
 * Shows a group's active tab, in place (no new elements, so a drag that starts on a tab keeps its pointer).
 * @param {TabsNode} node
 */
function showGroupTab(node) {
  const group = groupElements.get(node);
  if (!group) return;
  for (const item of node.items) {
    if (isAway(state.tabs.get(item.tabId))) continue;
    const shown = item.tabId === node.active;
    state.tabs.get(item.tabId)?.view?.el.classList.toggle(TAB_HIDDEN, !shown);
    const tabEl = /** @type {HTMLElement | null} */ (group.querySelector(`.tab-strip > [data-tab="${item.tabId}"]`));
    tabEl?.classList.toggle('active', shown);
    tabEl?.setAttribute('aria-selected', String(shown));
    // The shown tab carries its terminal's title bar (name, status, chips and buttons), so the pane needs none of
    // its own; the others keep theirs, hidden, in their panes.
    const tab = state.tabs.get(item.tabId);
    const header = tab?.view?.header;
    if (header && tabEl) {
      if (shown) tabEl.append(header);
      // It has a header, so it has its view.
      else if (header.parentElement !== /** @type {TabView} */ (/** @type {Tab} */ (tab).view).el) {
        /** @type {TabView} */ (/** @type {Tab} */ (tab).view).el.prepend(header);
      }
      tabEl.classList.toggle('has-header', shown);
    }
    // The shown tab scrolls into the strip's view when the tabs don't all fit.
    if (shown && tabEl) requestAnimationFrame(() => {
      const strip = /** @type {HTMLElement} */ (tabEl.parentElement);
      const left = tabEl.offsetLeft - strip.offsetLeft, right = left + tabEl.offsetWidth;
      if (left < strip.scrollLeft) strip.scrollLeft = left - STRIP_TAB_MARGIN_PX;
      else if (right > strip.scrollLeft + strip.clientWidth) {
        strip.scrollLeft = right - strip.clientWidth + STRIP_TAB_MARGIN_PX;
      }
    });
  }
}

// ---- Linux: terminals dragged with the system's drag and drop ----

/**
 * Linux: a terminal is dragged with the system's own drag and drop, as VS Code's tabs: a label with its icon and name
 * follows the pointer anywhere, out of the window too (on Wayland nothing else can). Let go outside the main window,
 * it opens in a window of its own; a detached one, dragged by its icon and name, lands back in the main window
 * wherever it's let go (a drop zone, else where it was). macOS too (the same page, its windows MacWindows').
 */
export const systemDrag = platform === PLATFORM.linux;
/** The root's data-tab-drag while terminals are dragged with the system's drag and drop (app.css). */
const SYSTEM_DRAG = 'system';
// The page's root says so (detached windows take it too): app.css marks the handle there.
if (systemDrag) document.documentElement.dataset.tabDrag = SYSTEM_DRAG;
/**
 * What a dragged terminal carries (its id). The main window knows the drag by systemDragged, not by this: between
 * windows WebKitGTK doesn't pass a type of its own along.
 */
const TAB_TYPE = 'application/x-termilly-tab';
/** The drag's picture (app.css), and where the pointer holds it. */
const DRAG_CHIP = 'drag-chip';
const CHIP_GRIP = Object.freeze({ x: 18, y: 15 });
/** The name in a drag's label or chip. */
const GHOST_NAME = '.ghost-name';
/** What a dragged terminal does when it lands: it moves there. */
const MOVE = 'move';
/**
 * A drag leaving one element of the main window enters another at once; this long after leaving with nothing entered,
 * it has left the window.
 */
const LEFT_AFTER_MS = 100;

/**
 * A panel (the Notepad) dragged by its title bar as a terminal is: its name and icon (markup), what opens it in a
 * window of its own (near a screen point, or exactly at place, its top left corner) and whether it did, whether it's in
 * a window of its own now, its handle there (Linux: what's dragged back; the rest of its title bar moves the window),
 * the edge it docks on now, where a point would dock it (let go there it docks on that edge), and what docks it there.
 * Anywhere else it goes out into a window of its own.
 * @typedef {{ name: string, icon: string, detach: (at?: { x: number, y: number }, place?: { x: number, y: number }) => boolean,
 *   isDetached: () => boolean, handle: string, side: () => string, dockAt: (x: number, y: number) => DockSpot | null,
 *   dockTo: (side: string) => void, still?: () => boolean }} PanelDrag still: it can't be dragged now
 */
/**
 * Where a dragged panel would dock: the edge, the place it would take, and what its outline says.
 * @typedef {{ side: string, zone: DOMRect | null, label: string }} DockSpot zone: none where a drop does nothing
 */

/**
 * The terminal or panel dragged with the system's drag and drop, while it is: where a terminal would land in the main
 * window, whether it's over the main window, whether it was dropped there, and the check that it has left (leftTimer,
 * while pending).
 * @type {{ tab: Tab | null, panel: PanelDrag | null, drop: Drop | null, over: boolean, dropped: boolean, leftTimer: number } | null}
 */
let systemDragged = null;

/**
 * A pane's title bar (or its tab in a group) dragged with the system's drag and drop.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function wireSystemDrag(tab, header) {
  header.draggable = true;
  // What the press was on: a drag's own target is always the draggable title bar, never its icon or name.
  /** @type {HTMLElement | null} */
  let pressed = null;
  header.addEventListener('mousedown', e => { pressed = targetOf(e); }, true);
  header.addEventListener('dragstart', e => {
    const own = header.classList.contains(STRIP_TAB) && targetOf(e).closest(PANE_HEADER); // the title bar's own drag
    if (own) return;
    const at = pressed ?? targetOf(e);
    if (at.closest('button, input') || (tab.detached && !at.closest(DRAG_HANDLE)) || isOffGrip(at) || !e.dataTransfer) return void e.preventDefault();
    e.stopPropagation();
    // Only a type of its own (no text: the desktop would take that as a file).
    e.dataTransfer.setData(TAB_TYPE, tab.id);
    e.dataTransfer.effectAllowed = MOVE;
    setDragLabel(tabBadgeHtml(tab), tabTitle(tab), header, e);
    systemDragged = { tab, panel: null, drop: null, over: false, dropped: false, leftTimer: 0 };
    // Not while the drag is starting: changing the page then can cancel it.
    setTimeout(() => { if (systemDragged?.tab === tab && !tab.detached) enterMain(systemDragged); });
  });
  header.addEventListener('dragend', e => endSystemDrag(e));
  // Shown and in use when clicked, as the pointer drag's press does elsewhere. On a click, not the press: changing the
  // page as the press starts can cancel the system's drag, and a drag ends with no click.
  header.addEventListener('click', e => {
    const at = targetOf(e);
    if (at.closest('button, input') || (header.classList.contains(STRIP_TAB) && at.closest(PANE_HEADER))) return;
    focusTab(tab);
  });
}

/**
 * A panel's title bar dragged with the system's drag and drop (Linux): out of the main window into a window of its
 * own, and back by its handle.
 * @param {HTMLElement} header
 * @param {PanelDrag} panel
 */
function wireSystemPanelDrag(header, panel) {
  header.draggable = true;
  /** @type {HTMLElement | null} */
  let pressed = null;
  header.addEventListener('mousedown', e => { pressed = targetOf(e); }, true);
  header.addEventListener('dragstart', e => {
    const at = pressed ?? targetOf(e);
    if (at.closest(CONTROLS) || panel.still?.() || (panel.isDetached() && !at.closest(panel.handle)) || !e.dataTransfer) return void e.preventDefault();
    e.dataTransfer.setData(TAB_TYPE, panel.name);
    e.dataTransfer.effectAllowed = MOVE;
    setDragLabel(panel.icon, panel.name, header, e);
    systemDragged = { tab: null, panel, drop: null, over: false, dropped: false, leftTimer: 0 };
  });
  header.addEventListener('dragend', e => endSystemDrag(e));
}

/** What in a title bar is its own (pressed, it does what it does; never a drag). */
const CONTROLS = 'button, input, select, textarea';
/** What a press on a panel's title bar is for, not for dragging it: also what's only a button by its role (Git's branch). */
const PRESSED = `${CONTROLS}, [role="button"]`;

/**
 * The drag's picture: a rounded chip with the icon and name of what's dragged, put under the pointer where the drag
 * starts. It stays in the page until the drag is under way: WebKitGTK takes its picture after dragstart, and one taken
 * away sooner left the drag without any.
 * @param {string} icon markup
 * @param {string} name
 * @param {HTMLElement} header
 * @param {DragEvent} e
 */
function setDragLabel(icon, name, header, e) {
  const doc = /** @type {Document} */ (header.ownerDocument);
  const chip = doc.createElement('div');
  chip.className = DRAG_CHIP;
  chip.innerHTML = `<span class="ghost-badge">${icon}</span><span class="ghost-name"></span>`;
  find(chip, GHOST_NAME).textContent = name;
  chip.style.left = `${e.clientX - CHIP_GRIP.x}px`;
  chip.style.top = `${e.clientY - CHIP_GRIP.y}px`;
  doc.body.append(chip);
  /** @type {DataTransfer} */ (e.dataTransfer).setDragImage(chip, CHIP_GRIP.x, CHIP_GRIP.y);
  const gone = () => chip.remove();
  header.addEventListener('drag', gone, { once: true });
  header.addEventListener('dragend', gone, { once: true });
}

/**
 * The drag is over the main window: what's there shows where it can land.
 * @param {NonNullable<typeof systemDragged>} d
 */
function enterMain(d) {
  clearTimeout(d.leftTimer);
  d.leftTimer = 0;
  if (d.over || !d.tab) return; // a panel shows nothing: it goes back to its own place
  d.over = true;
  const ws = activeWs();
  if (ws) showGuides(ws, d.tab);
  if (!d.tab.detached) /** @type {TabView} */ (d.tab.view).el.classList.add(DRAG_SOURCE);
}

/**
 * The drag has left the main window (or ended): nothing shows where it would land.
 * @param {NonNullable<typeof systemDragged>} d
 */
function leaveMain(d) {
  clearTimeout(d.leftTimer);
  d.leftTimer = 0;
  d.over = false;
  d.drop = null;
  showDrop(null);
  hideGuides();
}

// Over the main window: where it would land; a detached terminal lands somewhere wherever it's let go.
document.addEventListener('dragover', e => {
  const d = systemDragged;
  if (!d || !e.dataTransfer) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = MOVE;
  enterMain(d);
  if (d.panel || !d.tab) return void panelOver(d, e);
  d.drop = findDropTarget(d.tab, e.clientX, e.clientY) ?? (d.tab.detached ? wholeWorkspaceDrop(d.tab) : null);
  showDrop(d.drop);
});

// Left an element: unless another is entered (or the drag moves on over one) right away, the drag has left the window.
document.addEventListener('dragleave', () => {
  const d = systemDragged;
  if (!d?.over) return;
  clearTimeout(d.leftTimer);
  d.leftTimer = window.setTimeout(() => leaveMain(d), LEFT_AFTER_MS);
});

document.addEventListener('drop', e => {
  const d = systemDragged;
  if (!d) return;
  e.preventDefault();
  d.dropped = true;
  const drop = d.drop;
  leaveMain(d);
  if (d.panel) panelDropped(d.panel, e);
  else if (d.tab?.detached) landBack(d.tab, drop ?? wholeWorkspaceDrop(d.tab));
  else if (d.tab && drop) dropPane(d.tab, drop, { x: e.screenX, y: e.screenY });
});

/**
 * The drag ended: dropped in the main window (done there), or let go anywhere else, where a terminal or panel from the
 * main window opens in a window of its own (on X11 where it was let go; Wayland places it itself).
 * @param {DragEvent} e
 */
function endSystemDrag(e) {
  const d = systemDragged;
  if (!d) return;
  systemDragged = null;
  const wasOver = d.over && !d.leftTimer; // leaving, if its check is pending
  leaveMain(d);
  if (d.tab) /** @type {TabView} */ (d.tab.view).el.classList.remove(DRAG_SOURCE);
  const detached = d.tab ? d.tab.detached : !!d.panel?.isDetached();
  if (d.dropped || detached || wasOver) return;
  const at = e.screenX || e.screenY ? { x: e.screenX, y: e.screenY } : undefined;
  if (d.tab) detachTab(d.tab, at);
  else d.panel?.detach(at);
}

/**
 * A panel dragged over the main window: where it would dock is outlined (not where it already is); from its window it
 * can be let go only there, from its dock anywhere.
 * @param {NonNullable<typeof systemDragged>} d
 * @param {DragEvent} e
 */
function panelOver(d, e) {
  d.over = true;
  const panel = /** @type {PanelDrag} */ (d.panel);
  const spot = panel.dockAt(e.clientX, e.clientY);
  const detached = panel.isDetached();
  const moves = spot && (detached || spot.side !== panel.side());
  showOutline(moves ? spot.zone : null, ZONE.window, null, spot?.label);
  if (detached) /** @type {DataTransfer} */ (e.dataTransfer).dropEffect = spot ? MOVE : NONE;
}

/**
 * A panel let go in the main window: on an edge it docks there; from its dock, anywhere else it goes out into a window
 * of its own (where it's let go).
 * @param {PanelDrag} panel
 * @param {DragEvent} e
 */
function panelDropped(panel, e) {
  const spot = panel.dockAt(e.clientX, e.clientY);
  if (spot) panel.dockTo(spot.side);
  else if (!panel.isDetached()) panel.detach({ x: e.screenX, y: e.screenY });
}

/**
 * A panel's window moved by its title bar (Windows), back over the main window: where it would dock is outlined and
 * the window goes see-through; let go there, it docks. Anywhere else it's only moved.
 * @param {(x: number, y: number) => DockSpot | null} dockAt
 * @param {(side: string) => void} dockTo
 * @returns {(x: number | null, y: number | null, dropped: boolean) => boolean}
 */
export const dockDrop = (dockAt, dockTo) => (x, y, dropped) => {
  const spot = x !== null && y !== null ? dockAt(x, y) : null;
  showOutline(spot && !dropped ? spot.zone : null, ZONE.window, null, spot?.label);
  if (spot && dropped) dockTo(spot.side);
  return !!spot;
};

/** A drop that does nothing (the pointer says so). */
const NONE = 'none';

/**
 * A detached terminal let go in the main window but on no drop zone: back in the shown workspace, where it was.
 * @param {Tab} tab
 * @returns {Drop}
 */
function wholeWorkspaceDrop(tab) {
  const ws = activeWs();
  return { target: tab, zone: ZONE.center, rect: (ws ? layerOf(ws) : container).getBoundingClientRect(), home: true };
}

// ---- Drag and drop within a workspace ----

const DRAG_THRESHOLD = 5;
/** Where the dragged pane's label floats, from the pointer. */
const GHOST_OFFSET = Object.freeze({ x: 14, y: 12 });
/** @type {Record<Zone, string>} */
const ZONE_LABELS = { left: 'Split left', right: 'Split right', top: 'Split up', bottom: 'Split down', center: 'Add as a tab', window: DETACH_LABEL };

/**
 * Drag a pane by its header (or its tab in a group); every other pane in the workspace shows where it can land.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
function wireDrag(tab, header) {
  // A team member's terminal stays where its run's page puts it: resized, never moved.
  if (tab.team) return;
  if (systemDrag) return wireSystemDrag(tab, header);
  header.addEventListener('pointerdown', e => {
    // A terminal in a window of its own has no layout to be dragged in.
    if (e.button !== 0 || tab.detached || targetOf(e).closest('button, input')) return;
    // A tab holding its terminal's title bar: the title bar's own handler takes the drag.
    if (header.classList.contains(STRIP_TAB) && targetOf(e).closest(PANE_HEADER)) return;
    if (isOffGrip(targetOf(e))) return;
    e.preventDefault();
    focusTab(tab);
    trackDrag(tab, header, e);
  });
}

/**
 * Follows one press on a pane's header: past the threshold it's a drag, and letting go drops the pane.
 * @param {Tab} tab
 * @param {HTMLElement} header
 * @param {PointerEvent} e
 */
function trackDrag(tab, header, e) {
  /** @type {Drop | null} */
  let drop = null;
  let outside = false;
  /** Where the terminal was as the drag began: a fifth of it out of there, and over nowhere else to land, it goes out. */
  const from = /** @type {TabView} */ (tab.view).el.getBoundingClientRect();
  followDrag(header, e, {
    // A lone terminal can go nowhere but out into a window of its own; that works too.
    begin: () => beginDrag(tab, e),
    move: (x, y) => {
      // Out of the main window (its picture follows the pointer there): let go, it opens in a window of its own.
      outside = followsPicture && outOfWindow(x, y);
      drop = outside ? null : findDropTarget(tab, x, y);
      if (!outside && !drop && !tab.detached && movedOut(from, x - e.clientX, y - e.clientY)) drop = { target: tab, zone: ZONE.window, rect: openingAt(from, x, y), inPlace: true };
      showDrop(drop);
    },
    end: (commit, screen) => {
      // Where its picture is: its window opens exactly there, and the picture stays until it has.
      const place = followsPicture ? { x: screen.x - grip.x, y: screen.y - grip.y } : undefined;
      const out = commit && (outside || drop?.zone === ZONE.window);
      endDrag(tab, out && !!place);
      if (out && place) detachTab(tab, undefined, place);
      else if (commit && drop) dropPane(tab, drop, screen);
      else focusTab(tab);
    },
  });
}

/**
 * Windows: a dragged terminal is a see-through picture of itself at its own size, following the pointer past the main
 * window too (its host shows it, DragPictureWindow); let go outside the main window, its window opens right where the
 * picture is. Elsewhere it shows a label, and goes out into a window of its own at the main window's edge.
 */
const followsPicture = platform === PLATFORM.windows;
/** The body's class while a dragged terminal's picture follows the pointer (app.css: no label). */
const PICTURE_DRAG = 'picture-drag';
/** Where the pointer took the dragged terminal, from its top left corner. */
let grip = { x: 0, y: 0 };

/**
 * Whether a point of the page is out of the main window (a drag holding the pointer still hears it there).
 * @param {number} x
 * @param {number} y
 */
const outOfWindow = (x, y) => x < 0 || y < 0 || x >= innerWidth || y >= innerHeight;

/**
 * A dragged terminal's picture following the pointer from now on, or none (null): the one shown goes.
 * @param {{ image: string, x: number, y: number, width: number, height: number } | null} picture
 */
function showDragPicture(picture) {
  if (followsPicture) send(PAGE.windowDragPicture, picture ?? {});
}

/**
 * What a drag does: when it starts (past the threshold), as the pointer moves (where it is in the page), and when it
 * ends: let go (commit) or not (Escape), and where the pointer was on the screen (a window opens there).
 * @typedef {{ begin: () => void, move: (x: number, y: number) => void,
 *   end: (commit: boolean, screen: { x: number, y: number }) => void }} DragSteps
 */

/**
 * Follows one press on a title bar, the pointer captured: past the threshold it's a drag (the label follows the
 * pointer), until it's let go or Escape cancels it.
 * @param {HTMLElement} header
 * @param {PointerEvent} e
 * @param {DragSteps} steps
 */
function followDrag(header, e, { begin, move, end }) {
  const start = { x: e.clientX, y: e.clientY };
  let dragging = false;
  /** Where the pointer is on the screen: a window it's dropped into opens there. */
  let screen = { x: e.screenX, y: e.screenY };
  header.setPointerCapture(e.pointerId);

  /** @param {PointerEvent} ev */
  const onMove = ev => {
    if (!dragging) {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
      dragging = true;
      begin();
    }
    dragGhost.style.transform = `translate(${ev.clientX + GHOST_OFFSET.x}px, ${ev.clientY + GHOST_OFFSET.y}px)`;
    screen = { x: ev.screenX, y: ev.screenY };
    move(ev.clientX, ev.clientY);
  };
  /** @param {boolean} commit */
  const finish = commit => {
    header.removeEventListener('pointermove', onMove);
    header.removeEventListener('pointerup', onUp);
    header.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    if (header.hasPointerCapture(e.pointerId)) header.releasePointerCapture(e.pointerId);
    if (dragging) end(commit, screen);
  };
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  /** @param {KeyboardEvent} ev */
  const onKey = ev => {
    if (ev.key !== 'Escape') return;
    // Capture phase, so the Escape never reaches the terminal.
    ev.preventDefault();
    ev.stopPropagation();
    finish(false);
  };

  header.addEventListener('pointermove', onMove);
  header.addEventListener('pointerup', onUp);
  header.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey, true);
}

/**
 * A panel's title bar (the Notepad's) dragged as a terminal's is: let go anywhere but its dock, in any direction, it
 * opens in a window of its own there. On Windows its see-through picture follows the pointer and the window opens
 * right where the picture is; on Linux the system's drag (a chip with its icon and name). In a window of its own its
 * title bar moves that window (js/windows.js), and dragged back over its dock (on Linux by its name, its handle) it
 * docks there.
 * @param {HTMLElement} header
 * @param {HTMLElement} panel
 * @param {PanelDrag} drag
 */
export function wireDragOut(header, panel, drag) {
  header.addEventListener('pointerdown', e => { if (e.button === 0 && !targetOf(e).closest(PRESSED)) takeFocus(panel); });
  if (systemDrag) return wireSystemPanelDrag(header, drag);
  header.addEventListener('pointerdown', e => {
    if (e.button !== 0 || panel.ownerDocument !== document || targetOf(e).closest(PRESSED) || drag.still?.()) return;
    e.preventDefault();
    trackPanelDrag(header, panel, drag, e);
  });
}

/**
 * Where a dragged panel lands now: another dock it's over, however far it went; or out into a window of its own once a
 * fifth of it has left where it was (over its own dock or nowhere); else nowhere yet.
 * @param {PanelDrag} drag
 * @param {DOMRect} from where it was as the drag began
 * @param {PointerEvent} e the press that began the drag
 * @param {number} x
 * @param {number} y
 * @returns {{ out: boolean, spot: DockSpot | null }}
 */
function panelLanding(drag, from, e, x, y) {
  const found = drag.dockAt(x, y);
  const out = (!found || found.side === drag.side()) && movedOut(from, x - e.clientX, y - e.clientY);
  return { out, spot: out ? null : found };
}

/**
 * Follows one press on a panel's title bar (pointer drag; Windows, macOS).
 * @param {HTMLElement} header
 * @param {HTMLElement} panel
 * @param {PanelDrag} drag
 * @param {PointerEvent} e
 */
function trackPanelDrag(header, panel, drag, e) {
  let out = false;
  let live = false;
  /** @type {DockSpot | null} */
  let spot = null;
  /** The picture is taken, so the label and outlines may show; where the pointer was until then. */
  let pickedUp = false;
  /** @type {{ x: number, y: number } | null} */
  let last = null;
  const from = panel.getBoundingClientRect(); // where it was as the drag began (panelLanding)
  /**
   * Near an edge it docks there, outlined. Out of where it was: the window it goes out into, outlined where it opens (on Windows its picture shows it).
   */
  const outline = () => {
    if (spot && spot.side !== drag.side()) showOutline(spot.zone, ZONE.window, null, spot.label);
    else showOutline(out && last && !followsPicture ? openingAt(from, last.x, last.y) : null, ZONE.window);
  };
  followDrag(header, e, {
    begin: () => {
      live = true;
      showGhost(drag.icon, drag.name);
      // The picture first, as a terminal's: the label and an outline shown before it's taken would be in it.
      pickUp(panel, e, () => live).then(() => {
        if (!live) return;
        pickedUp = true;
        document.body.classList.add(DRAGGING_PANE);
        outline();
      });
    },
    move: (x, y) => {
      ({ out, spot } = panelLanding(drag, from, e, x, y));
      last = { x, y };
      if (pickedUp) outline();
    },
    end: (commit, screen) => {
      live = false;
      document.body.classList.remove(DRAGGING_PANE, PICTURE_DRAG);
      showOutline(null, ZONE.window);
      // Where its picture is: its window opens exactly there, and takes the picture away once it shows (js/windows.js).
      const place = followsPicture ? { x: screen.x - grip.x, y: screen.y - grip.y } : undefined;
      if (commit && out && drag.detach(place ? undefined : screen, place) && place) return;
      if (commit && spot) drag.dockTo(spot.side);
      showDragPicture(null);
    },
  });
}

/**
 * Windows: what's dragged, as a see-through picture at its own size, follows the pointer from now on (once it's taken,
 * if the drag is still on), held where the pointer took it.
 * @param {HTMLElement} el
 * @param {PointerEvent} e the press that started the drag
 * @param {() => boolean} still whether the drag is still on
 * @returns {Promise<void>} once the picture is taken, or there's none to take
 */
async function pickUp(el, e, still) {
  const r = el.getBoundingClientRect();
  grip = { x: e.clientX - r.left, y: e.clientY - r.top };
  if (!followsPicture) return;
  const url = await pictureOf(r).catch(() => null);
  if (!url || !still()) return;
  document.body.classList.add(PICTURE_DRAG);
  showDragPicture({ image: url.slice(url.indexOf(',') + 1), x: grip.x, y: grip.y, width: r.width, height: r.height });
}

/**
 * A dragged pane let go over a drop: beside or into another, or out into a window of its own where it was let go.
 * @param {Tab} tab
 * @param {Drop} drop
 * @param {{ x: number, y: number }} screen
 */
function dropPane(tab, drop, screen) {
  if (drop.zone === ZONE.window) detachTab(tab, screen);
  else movePane(tab, drop.target, drop.zone);
}

/**
 * @param {Tab} source
 * @param {PointerEvent} e the press that started it
 */
function beginDrag(source, e) {
  showGuides(/** @type {Workspace} */ (wsById(source.wsId)), source);
  const r = /** @type {TabView} */ (source.view).el.getBoundingClientRect();
  grip = { x: e.clientX - r.left, y: e.clientY - r.top };
  // The terminal's picture first (the outline of a window it would open in shows it, and on Windows it follows the
  // pointer), then the label and its pane dimmed, so neither is in the picture.
  dragged = source;
  takeShot(source).catch(() => {}).then(() => {
    if (dragged !== source) return;
    document.body.classList.add(DRAGGING_PANE);
    if (shot && followsPicture) {
      document.body.classList.add(PICTURE_DRAG);
      showDragPicture({ image: shot.slice(shot.indexOf(',') + 1), x: grip.x, y: grip.y, width: r.width, height: r.height });
    }
    // The terminal's own badge, as its title bar shows it, and its name.
    showGhost(tabBadgeHtml(source), tabTitle(source));
    /** @type {TabView} */ (source.view).el.classList.add(DRAG_SOURCE);
  });
}

/** The drop shown now (showDrop), shown again once the dragged terminal's picture is in. */
/** @type {Drop | null} */
let shownDrop = null;
/** The terminal being dragged in this window, while it is. */
/** @type {Tab | null} */
let dragged = null;
/** Its picture as the drag began (a data URL), for the outline of a window it would open in; none where none was taken. */
/** @type {string | null} */
let shot = null;

/**
 * A picture of a terminal as it is now: the host's picture of the page (none on macOS yet), cut to its pane.
 * @param {Tab} tab
 * @returns {Promise<void>}
 */
async function takeShot(tab) {
  shot = null;
  const url = await pictureOf(/** @type {TabView} */ (tab.view).el.getBoundingClientRect());
  if (!url || dragged !== tab) return;
  shot = url;
  // The pointer may already be where it would open, and still: the outline shows the picture now.
  showDrop(shownDrop);
}

/**
 * A picture of part of the page as it is now (a JPEG data URL): the host's picture of the page (none on macOS yet),
 * cut to `r`.
 * @param {DOMRect} r
 * @returns {Promise<string | null>}
 */
async function pictureOf(r) {
  const reply = await request(PAGE.windowCapture, {});
  if (!reply.image) return null;
  const page = new Image();
  page.src = `data:${JPEG};base64,${reply.image}`;
  await page.decode();
  // The picture is at the screen's pixels.
  const scale = page.naturalWidth / innerWidth;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(r.width * scale);
  canvas.height = Math.round(r.height * scale);
  canvas.getContext(CANVAS_2D)?.drawImage(page, r.left * scale, r.top * scale, r.width * scale, r.height * scale, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(JPEG);
}

/**
 * The label that follows the pointer while something is dragged: its icon (markup) and name.
 * @param {string} icon
 * @param {string} name
 */
function showGhost(icon, name) {
  find(dragGhost, '.ghost-badge').innerHTML = icon;
  find(dragGhost, GHOST_NAME).textContent = name;
}

/**
 * The docking compass on every pane of a workspace a dragged terminal can land on.
 * @param {Workspace} ws
 * @param {Tab} source
 */
function showGuides(ws, source) {
  for (const t of tabsOf(ws)) {
    if (t !== source && !t.detached) {
      /** @type {TabView} */ (t.view).el.append(/** @type {Element} */ (dockGuideTemplate.content.firstElementChild).cloneNode(true));
    }
  }
}

/** The compasses and the drop outline gone. */
function hideGuides() {
  for (const guide of document.querySelectorAll('.pane > .dock-guide')) guide.remove();
  showDrop(null);
}

/** A detached terminal's window being moved over the main window: where it would land there, while it is. */
/** @type {{ tab: Tab, drop: Drop | null } | null} */
let draggedBack = null;

/**
 * A detached terminal's window moved by its title bar, over the main window at x, y (null when it isn't over it):
 * the compasses and the outline show where it would land in the workspace shown, as for a pane dragged there, and
 * let go over one it goes there, its window closing. True while it would land somewhere (js/windows.js).
 * @param {Tab} tab
 * @param {number | null} x
 * @param {number | null} y
 * @param {boolean} dropped
 */
function dragBack(tab, x, y, dropped) {
  const ws = activeWs();
  const over = x !== null && y !== null && !!ws;
  if (over && !draggedBack) {
    draggedBack = { tab, drop: null };
    showGuides(/** @type {Workspace} */ (ws), tab);
  } else if (!over && draggedBack) {
    draggedBack = null;
    hideGuides();
  }
  if (draggedBack) {
    draggedBack.drop = findDropTarget(tab, /** @type {number} */ (x), /** @type {number} */ (y));
    showDrop(draggedBack.drop);
  }
  const drop = draggedBack?.drop ?? null;
  if (dropped && draggedBack) {
    draggedBack = null;
    hideGuides();
    if (drop) landBack(tab, drop);
  }
  return !!drop;
}

/**
 * A detached terminal dropped into the main window: back in its workspace, moved to the shown one if that's another,
 * then beside or into the pane it was dropped on; dropped on a workspace with nothing in it, it just goes there.
 * @param {Tab} tab
 * @param {Drop} drop
 */
function landBack(tab, drop) {
  attachTab(tab);
  if (drop.home) {
    const ws = activeWs();
    if (ws && ws.id !== tab.wsId) moveTab(tab, ws.id);
    return;
  }
  if (drop.target.wsId !== tab.wsId) moveTab(tab, drop.target.wsId);
  // Only beside a terminal of its own workspace (a team member can't go into another one: moveTab refused it).
  if (drop.target.wsId === tab.wsId) movePane(tab, drop.target, drop.zone);
}

/**
 * A detached terminal over the shown workspace while nothing of it is on screen (all its terminals are in windows of
 * their own, or it has none): the whole workspace is where it lands. Null anywhere else.
 * @param {Tab} source
 * @param {number} x
 * @param {number} y
 * @returns {Drop | null}
 */
function emptyWorkspaceDrop(source, x, y) {
  const ws = activeWs();
  if (!ws || !source.detached) return null;
  const layer = layerOf(ws);
  const r = layer.getBoundingClientRect();
  const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  if (!inside || layer.querySelector(PANE)) return null;
  return { target: source, zone: ZONE.center, rect: r, home: true };
}

/**
 * @param {Tab} source
 * @param {boolean} [keepPicture] it opens in a window of its own where its picture is: the picture goes once it has
 */
function endDrag(source, keepPicture = false) {
  dragged = null;
  shot = null;
  if (!keepPicture) showDragPicture(null);
  document.body.classList.remove(DRAGGING_PANE, PICTURE_DRAG);
  /** @type {TabView} */ (source.view).el.classList.remove(DRAG_SOURCE);
  hideGuides();
}

/**
 * Which pane is under the pointer, and which of its zones: a compass cell it's on, its title bar (join as a tab),
 * else its top or bottom third, else its left or right half. Over a group's tab strip it's always the middle (join the group). A tab dragged within
 * its own group can only leave it,
 * beside it. At the app window's edge it goes out into a window of its own.
 * @param {Tab} source
 * @param {number} x
 * @param {number} y
 * @returns {Drop | null}
 */
function findDropTarget(source, x, y) {
  // A detached terminal is already in a window of its own: the main window's edge and the compass's corner are nothing
  // to it. Otherwise, at the app window's very edge, or out of it: into a window of its own (not on Windows, where its
  // picture goes on past the edge and it opens wherever it's let go out there).
  if (atAppEdge(x, y)) return source.detached || followsPicture || systemDrag ? null : windowDrop(source, x, y);
  const under = document.elementFromPoint(x, y);
  // A detached terminal lands in the workspace shown, whichever it came from.
  const lands = (/** @type {Tab} */ target) => target.wsId === source.wsId || !!source.detached;
  const strip = under?.closest('.tab-strip');
  if (strip) {
    const groupEl = /** @type {HTMLElement} */ (strip.closest('.tab-group'));
    const target = state.tabs.get(
      /** @type {string} */ (/** @type {HTMLElement | null} */ (groupEl.querySelector('.strip-tab.active'))?.dataset.tab));
    const tws = target && /** @type {Workspace} */ (wsById(target.wsId));
    if (!target || !tws || !lands(target) || groupOf(tws, target.id) === groupOf(tws, source.id)) return null;
    return { target, zone: ZONE.center, rect: strip.getBoundingClientRect() }; // the strip it joins, outlined
  }
  const el = /** @type {HTMLElement | null | undefined} */ (under?.closest(PANE));
  const target = el && state.tabs.get(/** @type {string} */ (el.dataset.tab));
  if (!target) return emptyWorkspaceDrop(source, x, y);
  if (!lands(target)) return null;
  const ws = /** @type {Workspace} */ (wsById(target.wsId));
  // Focus shows one terminal: there is nothing to put another beside.
  if (isFocusView(ws)) return null;
  const ownGroup = target === source && groupOf(ws, source.id);
  if (target === source && !ownGroup) return null;
  const drop = paneZone(/** @type {HTMLElement} */ (el), target, x, y);
  if (drop.zone === ZONE.window) return source.detached ? null : windowDrop(source, x, y, target);
  if (ownGroup) {
    // Out of its own group: beside the whole group.
    if (drop.zone === ZONE.center) return null;
    drop.rect = groupElements.get(ownGroup)?.getBoundingClientRect() ?? drop.rect;
  } else if (groupOf(ws, target.id) && drop.zone !== ZONE.center) {
    // Beside a group, not inside it: the preview covers the whole group.
    drop.rect = groupElements.get(/** @type {TabsNode} */ (groupOf(ws, target.id)))?.getBoundingClientRect() ?? drop.rect;
  }
  return drop;
}

/**
 * @param {HTMLElement} el
 * @param {Tab} target
 * @param {number} x
 * @param {number} y
 * @returns {Drop}
 */
function paneZone(el, target, x, y) {
  const r = el.getBoundingClientRect();
  // Over the docking compass in the middle, its cells pick the zone: no need to go to the pane's edge.
  for (const cell of /** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(':scope > .dock-guide > .dock-cell'))) {
    if (onCell(cell, x, y)) return { target, zone: /** @type {Zone} */ (cell.dataset.zone), rect: r };
  }
  // Over its title bar it joins as a tab, as over a group's strip of tabs; the outline is the title bar alone.
  const head = el.querySelector(':scope > .pane-header')?.getBoundingClientRect();
  if (head && y >= head.top && y <= head.bottom) return { target, zone: ZONE.center, rect: head };
  // Anywhere else splits it: above or below in the top and bottom thirds of what's under the title bar, else left or
  // right by the half the pointer is in, so the outline shows as soon as the pointer is in and changes side right at
  // the middle.
  const below = head?.bottom ?? r.top;
  const strip = (r.bottom - below) * TOP_BOTTOM_SHARE;
  /** @type {Zone} */
  const zone = y < below + strip ? ZONE.top
    : y > r.bottom - strip ? ZONE.bottom
      : x < r.left + r.width / 2 ? ZONE.left : ZONE.right;
  // Above, the outline leaves the title bar out (that's where it would join as a tab).
  if (zone === ZONE.top) return { target, zone, rect: new DOMRect(r.left, below, r.width, r.bottom - below) };
  return { target, zone, rect: r };
}

/**
 * Dropping a pane into a window of its own: the outline is the window where it opens, the pane's shape but smaller.
 * @param {Tab} source
 * @param {number} x
 * @param {number} y
 * @param {Tab} [over] the pane whose compass cell it's on
 * @returns {Drop}
 */
function windowDrop(source, x, y, over) {
  // The terminal's own shape, as its window opens (at least a window's narrowest), smaller, with its picture in it.
  return { target: source, zone: ZONE.window, rect: windowOutline(/** @type {TabView} */ (source.view).el, x, y, true), over };
}

/**
 * The window something would open in, let go at x, y: its corner just before the pointer, where the window will open
 * (js/windows.js); its shape but smaller, or (fullSize) the window as it opens, at WINDOW_SHOT_SCALE of its size.
 * @param {HTMLElement} el
 * @param {number} x
 * @param {number} y
 * @param {boolean} [fullSize]
 */
function windowOutline(el, x, y, fullSize = false) {
  const shape = el.getBoundingClientRect();
  const scale = fullSize ? WINDOW_SHOT_SCALE : Math.min(1, WINDOW_PREVIEW.w / shape.width, WINDOW_PREVIEW.h / shape.height);
  const w = (fullSize ? Math.max(shape.width, MIN_WIDTH_PX) : shape.width) * scale, h = shape.height * scale;
  const left = Math.max(0, Math.min(innerWidth - w, x - OFFSET_PX));
  const top = Math.max(0, Math.min(innerHeight - h, y - OFFSET_PX));
  return new DOMRect(left, top, w, h);
}

/**
 * The window a terminal or panel dragged out opens in, let go at x, y: its size, where it opens (on Windows where its
 * picture is, held where the pointer took it; elsewhere just before the pointer, js/windows.js).
 * @param {DOMRect} from its place as the drag began (its size)
 * @param {number} x
 * @param {number} y
 */
function openingAt(from, x, y) {
  const at = followsPicture ? { x: x - grip.x, y: y - grip.y } : { x: x - OFFSET_PX, y: y - OFFSET_PX };
  return new DOMRect(at.x, at.y, from.width, from.height);
}

/**
 * At the app window's very edge (or past it): where a dragged thing goes out into a window of its own.
 * @param {number} x
 * @param {number} y
 */
const atAppEdge = (x, y) => x <= WINDOW_EDGE_PX || y <= WINDOW_EDGE_PX || x >= innerWidth - WINDOW_EDGE_PX || y >= innerHeight - WINDOW_EDGE_PX;

/**
 * Whether the pointer is on a compass cell (a little around it counts).
 * @param {HTMLElement} cell
 * @param {number} x
 * @param {number} y
 */
function onCell(cell, x, y) {
  const c = cell.getBoundingClientRect();
  return x >= c.left - CELL_SLACK_PX && x <= c.right + CELL_SLACK_PX && y >= c.top - CELL_SLACK_PX && y <= c.bottom + CELL_SLACK_PX;
}

/** @param {Drop | null} drop */
function showDrop(drop) {
  shownDrop = drop;
  // Out into a window: the compass cell it's on lights up, or at the app window's edge every compass's.
  const outToWindow = drop?.zone === ZONE.window;
  const shownOn = outToWindow ? drop.over : drop?.target;
  for (const guide of document.querySelectorAll('.pane > .dock-guide')) {
    const isTarget = !!shownOn && guide.parentElement === /** @type {TabView} */ (shownOn.view).el;
    const lit = isTarget || (outToWindow && !shownOn);
    guide.classList.toggle(HOVER, lit);
    for (const cell of /** @type {HTMLCollectionOf<HTMLElement>} */ (guide.children)) {
      // lit is only true with a drop.
      cell.classList.toggle(ACTIVE, lit && cell.dataset.zone === /** @type {Drop} */ (drop).zone);
    }
  }
  // A terminal going out into a window of its own shows its picture in the outline.
  // On Windows the dragged picture is the window's preview: an outline over it would only blur its edges.
  showOutline(drop?.inPlace && followsPicture ? null : drop?.rect ?? null, drop?.zone ?? ZONE.center, drop?.zone === ZONE.window && drop.target === dragged && !drop.inPlace ? shot : null);
}

/**
 * The outline of where a dragged thing lands, with what it does: the part of `r` its zone takes (a side's half, all of
 * it for a tab or a window). None (null) takes it away.
 * @param {DOMRect | null} r
 * @param {Zone} zone
 * @param {string | null} [picture] what it would show (a terminal's picture, as a data URL), faint under the label
 * @param {string} [label] what it says, if not its zone's
 */
function showOutline(r, zone, picture = null, label = ZONE_LABELS[zone]) {
  dropPreview.classList.toggle(WITH_SHOT, !!picture && !!r);
  if (picture) dropPreview.style.setProperty(SHOT_VAR, `url("${picture}")`);
  else dropPreview.style.removeProperty(SHOT_VAR);
  if (!r) {
    dropPreview.classList.remove(VISIBLE);
    return;
  }
  const half = { w: r.width / 2, h: r.height / 2 };
  const box = {
    left: { x: r.left, y: r.top, w: half.w, h: r.height },
    right: { x: r.left + half.w, y: r.top, w: half.w, h: r.height },
    top: { x: r.left, y: r.top, w: r.width, h: half.h },
    bottom: { x: r.left, y: r.top + half.h, w: r.width, h: half.h },
    center: { x: r.left, y: r.top, w: r.width, h: r.height },
    window: { x: r.left, y: r.top, w: r.width, h: r.height },
  }[zone];
  // Shown afresh, it's at its place at once rather than sliding from where it was last.
  const appearing = !dropPreview.classList.contains(VISIBLE);
  dropPreview.classList.toggle(PLACING, appearing);
  dropPreview.classList.toggle(FOLLOWS, zone === ZONE.window);
  Object.assign(dropPreview.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
  /** @type {Element} */ (dropPreview.firstElementChild).textContent = label;
  dropPreview.classList.add(VISIBLE);
  if (appearing) {
    void dropPreview.offsetWidth; // the place is taken before the sliding comes back
    dropPreview.classList.remove(PLACING);
  }
}

/**
 * Moves a pane next to another (left/right/top/bottom; beside the whole group when that one is in a tab group), or
 * into it as a tab (center: the two become a tab group, or the pane joins the target's group, after its tab).
 * @param {Tab} source
 * @param {Tab} target
 * @param {Zone} zone
 */
function movePane(source, target, zone) {
  const ws = /** @type {Workspace} */ (wsById(source.wsId));
  /** @type {LeafNode} */
  const leaf = { kind: NODE.leaf, tabId: source.id };
  if (zone === ZONE.center) {
    if (groupOf(ws, source.id) && groupOf(ws, source.id) === groupOf(ws, target.id)) return;
    detachLeaf(ws, source.id);
    joinAsTab(ws, /** @type {LeafNode} */ (findLeaf(ws, target.id)), leaf);
  } else {
    // Leaving its own group, the pane goes beside what's left of the group.
    const rest = detachLeaf(ws, source.id);
    const anchor = /** @type {LayoutNode} */ (target === source ? rest : groupOf(ws, target.id) ?? findLeaf(ws, target.id));
    const before = zone === ZONE.left || zone === ZONE.top;
    ws.root = replaceNode(ws.root, anchor, {
      kind: NODE.split,
      dir: zone === ZONE.left || zone === ZONE.right ? SPLIT.row : SPLIT.column,
      ratio: SPLIT_EVEN,
      a: before ? leaf : anchor,
      b: before ? anchor : leaf,
    });
  }
  ws.focusId = source.id;
  renderWorkspace(ws);
  emit(EVENTS.workspaces); // the sidebar lists terminals in layout order
  focusTab(source);
  persist();
}

// ---- Output ----

/**
 * Marks a tab in a hidden workspace, or behind the one Focus shows, as having new output (start-up and resize repaints don't count).
 * @param {Tab} tab
 */
export function noteOutput(tab) {
  const quietNow = isQuiet(tab);
  if (tab.attention || quietNow || (tab.wsId === state.activeId && !behindFocus(tab))) return;
  // An agent that reports (hooks, or Claude Code's poll) redraws its screen on its own: what it has to say comes in the
  // notification center, not from new output. One that doesn't report keeps the dot, and a shell back at its prompt
  // after the agent exited gets it at once.
  if (runsClaude(tab)) return;
  tab.attention = true;
  emit(EVENTS.tab, tab);
}
