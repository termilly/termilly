// @ts-check
// Git, To do and Notepad pages in a workspace: sent there, each is a row under the workspace's terminals
// (js/workspacetoolrows.js) and stands where a chat does, on the empty workspace's page (css/workspacetools.css). In
// Focus one shows in place of the terminals; in Tiles they're beside them. There's one Git, one To do and one Notepad:
// the workspace in front borrows it, and gives it back as another one comes in front.

import { state, on, emit, persist, EVENTS, SPLIT } from './store.js';
import { setToolPlaces, renderWorkspace, showTool, restoreFocus } from './panes.js';
import { TAB_HIDDEN, TOOL_PANE } from './workspacelayer.js';
import { isFocusView } from './workspaceview.js';
import { keepElementScroll } from './scrollkeep.js';
import { escapeHtml } from './ui.js';
import { sameFolder } from './worktreeplacerules.js';
import { targetOf } from './dom.js';
import { TOOL, toolKey, toolsOf, toolIn, frontTool, toolsFill, TOOL_WIDTH, isFull, liveTools, addTool, dropTool } from './workspacetoolrules.js';

/** @typedef {import('./workspacetooltypes.js').WorkspaceTool} WorkspaceTool */
/** @typedef {import('./workspacetooltypes.js').ToolHost} ToolHost */

/** The tools by kind, as their modules register them. @type {Map<string, ToolHost>} */
const hosts = new Map();
/** The tools the workspace in front has borrowed, by kind. wide: as it was last told. @type {Map<string, { ws: Workspace, tool: WorkspaceTool, wide: boolean }>} */
const lent = new Map();
/** The kinds the user opened outside the workspace that has them, until they're shown there again. @type {Set<string>} */
const out = new Set();
/** Each workspace's panes for its tools, by the tool's key. @type {WeakMap<Workspace, Map<string, HTMLElement>>} */
const panes = new WeakMap();
/** What was shown last in each workspace, by key, and where it was scrolled. @type {WeakMap<Workspace, Map<string, Array<() => void>>>} */
const last = new WeakMap();
/** How the tiles over each other share their room, by the lower one's. @type {WeakMap<HTMLElement, { dir: string, ratio: number }>} */
const shares = new WeakMap();

/** What had the keyboard last in each pane. @type {WeakMap<HTMLElement, HTMLElement>} */
const typedIn = new WeakMap();

/** The class of a workspace in Focus with tools behind its terminals, and while one is in front of them. */
const OVER = 'tool-over';
const IN_FRONT = 'tool-front';
const FOCUSED = 'focused';
/** What a pane holds while its tool isn't in it. */
const REST = 'tool-rest';
/** In Tiles, the terminals keep the larger part until the divider is moved. */
const FIRST_SHARE = 0.6;

/** @param {string} kind @param {ToolHost} host */
export const registerTool = (kind, host) => void hosts.set(kind, host);
/** @param {string} kind */
export const hostOf = kind => /** @type {ToolHost} */ (hosts.get(kind));

/** Whether a tool is in a workspace's page now. @param {string} kind */
export const lentTool = kind => lent.get(kind) ?? null;

/** The workspace in front, if it's one of this PC's. */
const inFront = () => state.workspaces.find(ws => ws.id === state.activeId) ?? null;

// ---- The panes ----

/** @param {Workspace} ws @param {WorkspaceTool} tool */
function paneFor(ws, tool) {
  const key = toolKey(tool), own = panes.get(ws) ?? new Map();
  panes.set(ws, own);
  const made = own.get(key);
  if (made) return /** @type {HTMLElement} */ (made);
  const pane = document.createElement('div');
  pane.className = `pane ${TOOL_PANE}`;
  pane.dataset.tool = key;
  // In Tiles a click in one, or the keyboard going there, makes it the one in use.
  pane.addEventListener('focusin', e => {
    typedIn.set(pane, targetOf(e));
    useTool(ws, key);
  });
  pane.addEventListener('mousedown', () => useTool(ws, key), true);
  pane.addEventListener('click', e => { if (targetOf(e).closest(`.${REST}`)) goToTool(ws, key); });
  own.set(key, pane);
  return pane;
}

/** Marks which one is in front, and how wide each is. @param {Workspace} ws */
function mark(ws) {
  const focus = isFocusView(ws);
  for (const tool of toolsOf(ws)) {
    const key = toolKey(tool), pane = paneFor(ws, tool), front = ws.toolFront === key;
    pane.classList.toggle(FOCUSED, front);
    pane.classList.toggle(TAB_HIDDEN, focus && !front);
    pane.dataset.wide = !focus ? TOOL_WIDTH.tile : isFull(tool) ? TOOL_WIDTH.full : TOOL_WIDTH.column;
    pane.parentElement?.closest(`.${OVER}`)?.classList.toggle(IN_FRONT, !!frontTool(ws));
  }
}

/**
 * A workspace's content with its tools: behind the terminals in Focus, beside them in Tiles; the content alone without any.
 * @type {import('./panes.js').ToolPlaces['around']}
 */
function around(ws, content, split) {
  const own = toolsOf(ws).map(tool => paneFor(ws, tool));
  if (!own.length) return content;
  mark(ws);
  if (isFocusView(ws)) {
    const over = document.createElement('div');
    over.className = `${OVER}${frontTool(ws) ? ` ${IN_FRONT}` : ''}`;
    over.append(...content ? [content] : [], ...own);
    return over;
  }
  const none = /** @type {Set<string>} */ (new Set());
  const column = own.reduceRight((under, pane, i) => split(shareOf(pane, own.length - i), pane, under, none));
  if (!content) return column;
  ws.toolShare ??= { dir: SPLIT.row, ratio: FIRST_SHARE };
  return split(ws.toolShare, content, column, new Set([...state.tabs.values()].filter(tab => tab.wsId === ws.id).map(tab => tab.id)));
}

/** How a tile shares its room with those under it: evenly until its divider is moved. @param {HTMLElement} pane @param {number} left how many share it */
function shareOf(pane, left) {
  const share = shares.get(pane) ?? { dir: SPLIT.column, ratio: 1 / left };
  shares.set(pane, share);
  return share;
}

// ---- Lending ----

/** @param {string} kind */
function takeBack(kind) {
  const at = lent.get(kind);
  if (!at) return;
  const host = hostOf(kind), key = toolKey(at.tool);
  const kept = last.get(at.ws) ?? new Map();
  last.set(at.ws, kept);
  kept.set(key, [...host.scrollers()].flatMap(el => keepElementScroll(el) ?? []));
  lent.delete(kind);
  host.giveBack();
}

/** @param {Workspace} ws @param {WorkspaceTool} tool */
function lend(ws, tool) {
  const pane = paneFor(ws, tool), key = toolKey(tool);
  pane.replaceChildren();
  lent.set(tool.kind, { ws, tool, wide: isFocusView(ws) && isFull(tool) });
  hostOf(tool.kind).lend(pane, ws, tool);
  for (const restore of last.get(ws)?.get(key) ?? []) restore();
  last.get(ws)?.set(key, []);
}

/** What a pane shows while its tool is elsewhere: the page's text, or where it is and the way back. @param {Workspace} ws @param {WorkspaceTool} tool */
function showRest(ws, tool) {
  const pane = paneFor(ws, tool), host = hostOf(tool.kind), name = escapeHtml(host.name(ws, tool));
  const away = out.has(tool.kind) || host.isOut();
  const what = away ? `<p>${escapeHtml(host.label)} is open elsewhere</p><button class="btn small">Show it here</button>` : host.still?.(tool) ?? '';
  const html = `<div class="files-head"><span class="title-icon">${host.icon}</span><span class="files-title">${name}</span></div><div class="tool-rest-body${away ? ' away' : ''}">${what}</div>`;
  const rest = /** @type {HTMLElement | null} */ (pane.querySelector(`:scope > .${REST}`)) ?? Object.assign(document.createElement('div'), { className: REST });
  if (rest.innerHTML !== html) rest.innerHTML = html;
  if (!pane.contains(rest)) pane.replaceChildren(rest);
}

/** Tells a tool its page got wider or narrower: picked, or the workspace went to Tiles or Focus. @param {string} kind */
function tellWidth(kind) {
  const at = lent.get(kind), wide = isWide(kind);
  if (!at || at.wide === wide) return;
  at.wide = wide;
  hostOf(kind).resized?.(at.tool);
}

/** The workspace in front has its tools, each in its pane; the others gave them back. */
function sync() {
  const ws = inFront();
  const wanted = ws ? liveTools(ws, last.get(ws)?.keys() ?? []) : new Map();
  for (const [kind, at] of [...lent]) {
    const want = wanted.get(kind);
    if (at.ws !== ws || !want || toolKey(want) !== toolKey(at.tool) || out.has(kind)) takeBack(kind);
  }
  if (!ws) return;
  for (const tool of toolsOf(ws)) {
    const host = hosts.get(tool.kind);
    if (!host) continue;
    if (lentTool(tool.kind)?.tool === tool) {
      tellWidth(tool.kind);
      continue;
    }
    if (wanted.get(tool.kind) === tool && !out.has(tool.kind) && !host.isOut()) lend(ws, tool);
    else showRest(ws, tool);
  }
}

/** A tool's window closed, or its dock: a workspace that has it shows it again. @param {string} kind */
export function toolReturned(kind) {
  out.delete(kind);
  sync();
}

/** The user opens a tool outside the workspace that shows it (a branch's Git, another page): it leaves its pane. @param {string} kind */
export function takeOut(kind) {
  if (!lent.has(kind)) return;
  out.add(kind);
  sync();
}

// ---- What the user does ----

/** The tool in use, without giving it the keyboard: it has it, or is about to. @param {Workspace} ws @param {string} key */
function useTool(ws, key) {
  if (ws.toolFront === key || !toolIn(ws, key)) return;
  ws.toolFront = key;
  for (const pane of document.querySelectorAll(`.ws-layer[data-ws="${CSS.escape(ws.id)}"] .pane.${FOCUSED}`)) pane.classList.remove(FOCUSED);
  mark(ws);
  if (toolsFill(ws) && isFocusView(ws)) renderWorkspace(ws);
  else if (ws.id === state.activeId) sync();
  emit(EVENTS.workspaces);
  persist();
}

/**
 * Goes to the tool of a kind the workspace in front has, if it's the one asked for (its Git for a folder of its repository,
 * the same Notepad page). False when it isn't: the tool opens where it always did.
 * @param {string} kind
 * @param {(ws: Workspace, tool: WorkspaceTool) => boolean} is
 */
export function showHere(kind, is) {
  const ws = inFront(), tool = ws && toolsOf(ws).find(t => t.kind === kind && is(ws, t));
  if (ws && tool) goToTool(ws, toolKey(tool));
  return !!tool;
}

/** Whether a tool in a workspace's page is on screen: in Focus, only while it's the one in front. @param {string} kind */
export function toolInSight(kind) {
  const at = lentTool(kind);
  return !!at && at.ws.id === state.activeId && (!isFocusView(at.ws) || frontTool(at.ws) === at.tool);
}

/** Whether the user is in a tool on the page of the workspace in front. @param {string} kind */
export const inUse = kind => frontTool(inFront())?.kind === kind;

/** Goes to one, bringing it in from its own window or its dock. @param {Workspace} ws @param {string} key */
export function goToTool(ws, key) {
  const tool = toolIn(ws, key);
  if (!tool) return;
  out.delete(tool.kind);
  if (lentTool(tool.kind)?.ws !== ws && hostOf(tool.kind).isOut()) hostOf(tool.kind).putAway();
  useTool(ws, key);
  if (ws.id === state.activeId) sync();
  showTool(ws);
}

/** The user went to a terminal, or to the workspace's own page. @param {Workspace} ws */
function leave(ws) {
  if (!ws.toolFront) return;
  ws.toolFront = undefined;
  mark(ws);
  if (!ws.root) renderWorkspace(ws);
  emit(EVENTS.workspaces);
  persist();
}

/** A workspace with no terminals has its own page behind its tools: a click on its name goes there. @param {string} id */
export function leaveTools(id) {
  const ws = inFront();
  if (ws?.id === id && !ws.root) leave(ws);
}

/** The user is in one again, after a terminal that opened by itself. @param {Workspace} ws @param {string} key */
function back(ws, key) {
  const pane = panes.get(ws)?.get(key), typing = pane && typedIn.get(pane);
  useTool(ws, key);
  if (ws.id !== state.activeId) return;
  restoreFocus();
  // Where the user was typing, not where the tool starts.
  if (typing?.isConnected && typing.closest(`.${TOOL_PANE}`) === pane) typing.focus({ preventScroll: true });
}

/** Draws a workspace's tools anew after one came, went or changed its view. @param {Workspace} ws */
function changed(ws) {
  renderWorkspace(ws);
  sync();
  emit(EVENTS.workspaces);
  persist();
}

/** @param {Workspace} ws @param {string} key */
export function removeTool(ws, key) {
  const wasFront = ws.toolFront === key;
  dropTool(ws, key);
  sync();
  panes.get(ws)?.delete(key);
  last.get(ws)?.delete(key);
  changed(ws);
  if (wasFront && ws.id === state.activeId) restoreFocus();
}

/**
 * Sends a tool to a workspace and goes there.
 * @param {WorkspaceTool} tool
 * @param {Workspace} ws
 */
export const sendTool = (tool, ws) => placeTool(hostOf(tool.kind).forWorkspace?.(tool, ws) ?? tool, ws);

/**
 * Gives a workspace a tool as it is and goes there. A Notepad page is in one workspace at a time.
 * @param {WorkspaceTool} tool
 * @param {Workspace} ws
 */
export function placeTool(tool, ws) {
  // Git on the workspace's own folder is its own Git, wherever it came from.
  if (sameFolder(tool.folder, ws.cwd)) tool = { ...tool, folder: undefined };
  const key = toolKey(tool);
  if (tool.kind === TOOL.notepad) for (const other of state.workspaces) if (other !== ws && toolIn(other, key)) removeTool(other, key);
  addTool(ws, tool);
  if (!lent.has(tool.kind)) hostOf(tool.kind).putAway();
  changed(ws);
  goToTool(ws, key);
}

/** @param {Workspace} from @param {WorkspaceTool} tool @param {Workspace} to */
export function moveTool(from, tool, to) {
  removeTool(from, toolKey(tool));
  placeTool(tool, to);
}

/**
 * Out of the workspace, into a window of its own; false when none could be opened.
 * @param {Workspace} ws
 * @param {WorkspaceTool} tool
 * @param {{ x: number, y: number }} [at] where it was dragged to (js/dockpanel.js detach)
 * @param {{ x: number, y: number }} [place]
 */
export function openOut(ws, tool, at, place) {
  if (hostOf(tool.kind).canOpenOut?.(ws, tool) === false) return false;
  // On its way out: no other page there borrows it meanwhile.
  out.add(tool.kind);
  removeTool(ws, toolKey(tool));
  return hostOf(tool.kind).openOut(ws, tool, at, place);
}

/** @param {Workspace} ws @param {WorkspaceTool} tool @param {boolean} full */
export function setWide(ws, tool, full) {
  tool.full = full;
  mark(ws);
  tellWidth(tool.kind);
  persist();
}

/** Whether the tool shown is as wide as the workspace now: in Tiles it's as wide as its tile, one column. @param {string} kind */
export function isWide(kind) {
  const at = lentTool(kind);
  return !!at && isFocusView(at.ws) && isFull(at.tool);
}

/**
 * A tool's button or shortcut, where the workspace in front has the tool: goes to it, and from it back to the terminal.
 * False where it hasn't, for the tool to open as it always did.
 * @param {string} kind
 */
export function toggleTool(kind) {
  const ws = inFront();
  const tool = ws && (lentTool(kind)?.tool ?? toolsOf(ws).find(t => t.kind === kind));
  if (!ws || !tool) return false;
  if (frontTool(ws) !== tool || !lent.has(kind)) return goToTool(ws, toolKey(tool)), true;
  leave(ws);
  showTool(ws);
  return true;
}

setToolPlaces({ around, shown: sync, focus: ws => focusFront(ws), leave, back });

/** The keyboard to the tool in front, or to the button that brings it here. @param {Workspace} ws */
function focusFront(ws) {
  const tool = /** @type {WorkspaceTool} */ (frontTool(ws));
  if (lentTool(tool.kind)?.tool === tool) hostOf(tool.kind).focus();
  else /** @type {HTMLElement | null} */ (paneFor(ws, tool).querySelector('button'))?.focus();
}

on(EVENTS.workspaceClosed, (/** @type {Workspace} */ ws) => {
  for (const [kind, at] of [...lent]) if (at.ws === ws) takeBack(kind);
});

// Another branch checked out: a page whose Git is elsewhere says so too.
on(EVENTS.workspaces, () => {
  for (const ws of state.workspaces) {
    for (const tool of toolsOf(ws)) {
      const title = panes.get(ws)?.get(toolKey(tool))?.querySelector(`.${REST} .files-title`), name = hosts.get(tool.kind)?.name(ws, tool);
      if (title && name && title.textContent !== name) title.textContent = name;
    }
  }
});

// A worktree about to be removed: its Git goes first, as a git at work in the folder would hold it.
on(EVENTS.worktreeRemoving, (/** @type {string} */ folder) => {
  for (const ws of state.workspaces) {
    for (const tool of toolsOf(ws)) if (sameFolder(tool.folder, folder)) removeTool(ws, toolKey(tool));
  }
});

// A Notepad page renamed, or closed there: its row follows.
let pagesBefore = '';
on(EVENTS.notepad, () => {
  const names = new Map(state.notepad.pages.map(page => [page.id, page.name]));
  const sent = state.workspaces.flatMap(ws => toolsOf(ws).filter(tool => tool.page).map(tool => ({ ws, tool })));
  const now = JSON.stringify(sent.map(({ tool }) => names.get(tool.page ?? '') ?? null));
  // A page that isn't in the box itself, in Tiles, shows what was typed in it elsewhere.
  if (now === pagesBefore) return void (sent.length > 1 && sync());
  pagesBefore = now;
  for (const { ws, tool } of sent) if (!names.has(tool.page ?? '')) removeTool(ws, toolKey(tool));
  sync();
  emit(EVENTS.workspaces);
});
