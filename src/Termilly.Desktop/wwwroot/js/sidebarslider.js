// @ts-check
// The sidebar as two sliders (Settings › Appearance › Layout): one row moves between computers, the row under it between
// that computer's workspaces, and only the open workspace's terminals are listed. Each row's name opens its list. Off,
// the sidebar lists every workspace (js/sidebar.js). What is open is always the workspace in front, so the arrows and
// the lists switch workspaces; each computer goes back to the workspace last open there.

import { state, wsById, tabsOf, newWorkspaceInFront } from './store.js';
import { showMenu, SEPARATOR } from './popups.js';
import { escapeHtml, ICONS } from './ui.js';
import { switchWorkspace } from './panes.js';
import { THIS_PC, thisKind, machineIcon } from './machines.js';
import { needsYou, rowHint } from './dock.js';
import { workspaceSwatch } from './workspacelist.js';
import { showsWorkspaceDots } from './workspacelook.js';
import { addComputer } from './addcomputer.js';
import { newWorkspaceRow } from './newworkspace.js';
import { isAgenticView } from './workspaceview.js';
import { showNewWorkspacePage } from './newworkspacepage.js';
import { NEW_WORKSPACE } from './newworkspacerules.js';
import { openNewMenu } from './newmenu.js';
import { sliderComputers, offlineRows, remoteRowsHtml, showThere, openComputerMenu, openWorkspaceMenuThere, openNewTerminalThere, openNewWorkspaceThere } from './remotepc.js';
import { targetOf } from './dom.js';

/** @typedef {import('./remotepc.js').SliderComputer} SliderComputer */
/** @typedef {import('./remotepc.js').SliderWorkspace} SliderWorkspace */
/**
 * What the sidebar draws for this PC's workspaces: the mark after a name, a workspace's terminals and team runs, and all
 * of them as balloons, while the one in front is in Agentic (js/agenticpane.js).
 * @typedef {{ mark: (ws: Workspace) => string, pane: (ws: Workspace) => string, balloons: () => string }} LocalLook
 */

/** Which way an arrow moves. */
const BACK = -1, FORTH = 1;
/** What the sliders' buttons say they do (data-*). */
const ATTR = Object.freeze({ computer: 'data-slide-pc', workspace: 'data-slide-ws', menu: 'data-slide-menu', add: 'data-slide-new' });
/** What the workspaces' arrows go to, in their titles. */
const WORKSPACE_NOUN = 'workspace';
/** The lists the two names open. */
const MENU = Object.freeze({ computer: 'pc', workspace: 'ws' });
/** The pane slides in from the side it came from (css/sidebar.css). @param {number} dir */
const slideFrom = dir => (dir === BACK ? 'from-left' : dir === FORTH ? 'from-right' : '');

/** Whether the sidebar shows sliders. */
export const slidersOn = () => !!state.settings.interface?.workspaceSlider;

/** Each computer's workspace last open there, so going back to a computer opens it again. @type {Map<string, string>} */
const lastOpen = new Map();
/** Which way the last move went, for the pane's slide: used by the next drawing that has another workspace. */
let moving = 0;
/** The workspace the sliders last drew. */
let drawnId = '';

/** The workspace being set up on New workspace's page (js/newworkspacepage.js): a place after this PC's workspaces. @type {SliderWorkspace} */
const DRAFT = Object.freeze({ id: 'new-workspace', name: NEW_WORKSPACE, color: '', needs: false, hint: '', mark: '' });

/** This PC as the sliders show it. @returns {SliderComputer} */
const thisPc = () => ({
  id: THIS_PC, name: 'This PC', icon: machineIcon(thisKind()), online: true,
  workspaces: [
    ...state.workspaces.map(ws => ({ id: ws.id, name: ws.name, color: ws.color, needs: tabsOf(ws).some(needsYou), hint: rowHint(ws), mark: '' })),
    ...(state.newWorkspace ? [DRAFT] : []),
  ],
});

/** The computers the arrows go through: this PC, then the paired ones that can be reached. */
const reachable = () => [thisPc(), ...sliderComputers().filter(c => c.online)];

/**
 * Where the workspace in front is: its computer and its place there (this PC's first when it's none of them).
 * @param {SliderComputer[]} computers
 */
function whereNow(computers) {
  // Its page covers whichever workspace is open, another computer's too, and it's made on this PC.
  if (newWorkspaceInFront()) return { pc: 0, ws: computers[0].workspaces.indexOf(DRAFT) };
  const remote = state.remoteSpaces.find(w => w.id === state.activeId);
  const pc = Math.max(0, remote ? computers.findIndex(c => c.id === remote.remote) : 0);
  const id = remote ? remote.remoteWs : state.activeId;
  return { pc, ws: Math.max(0, computers[pc].workspaces.findIndex(w => w.id === id)) };
}

/** @param {number} i @param {number} count */
const wrap = (i, count) => (i + count) % count;
/** @param {{ needs: boolean }[]} list */
const anyNeeds = list => list.some(x => x.needs);

/**
 * An arrow; marked when something on its side needs the user.
 * @param {string} attr @param {number} dir @param {string} noun @param {boolean} flagged @param {boolean} alone
 */
const arrowHtml = (attr, dir, noun, flagged, alone) => `<button class="side-btn sl-arrow${dir === BACK ? ' back' : ''}" ${attr}="${dir}" title="${dir === BACK ? 'Previous' : 'Next'} ${noun}"${alone ? ' disabled' : ''}>${ICONS.rowChevron}${flagged ? '<span class="sl-flag"></span>' : ''}</button>`;

/**
 * A slider's row: the name that opens its list, its caret right after it, where it is in the list between the two arrows
 * (research/mockups/workspace-slider-stepper A), so stepping keeps the pointer in one place, then at the row's end a +
 * shown while pointed at (none without adds).
 * @param {{ attr: string, noun: string, name: string, menu: string, data: string, title: string, adds: string, at: number, list: { needs: boolean }[] }} row
 */
function barHtml({ attr, noun, name, menu, data, title, adds, at, list }) {
  const alone = list.length < 2;
  return `<div class="sl-bar${menu === MENU.computer ? ' pc' : ''}">
    <button class="sl-picker" ${ATTR.menu}="${menu}" ${data} title="${escapeHtml(title)}">${name}<span class="sl-caret">${ICONS.rowChevron}</span></button>
    <span class="sl-step">${arrowHtml(attr, BACK, noun, anyNeeds(list.slice(0, at)), alone)}<span class="sl-count">${at + 1} / ${list.length}</span>${arrowHtml(attr, FORTH, noun, anyNeeds(list.slice(at + 1)), alone)}</span>
    ${adds ? `<button class="side-btn sl-new" ${ATTR.add}="${menu}" title="${escapeHtml(adds)}">${ICONS.rowPlus}</button>` : ''}</div>`;
}

/** The computers' row: its + adds a workspace on that computer. @param {SliderComputer} c @param {number} at @param {SliderComputer[]} computers */
export const computerBarHtml = (c, at, computers) => barHtml({
  attr: ATTR.computer, noun: 'computer', menu: MENU.computer, at, list: computers.map(x => ({ needs: anyNeeds(x.workspaces) })),
  name: `<span class="mc-icon">${c.icon}</span><span class="mc-name">${escapeHtml(c.name)}</span>`,
  data: c.id === THIS_PC ? 'data-machine' : `data-slide-computer="${escapeHtml(c.id)}"`, title: 'All computers',
  adds: c.id === THIS_PC ? NEW_WORKSPACE : `New workspace on ${c.name}`,
});

/** @param {SliderComputer} c @param {SliderWorkspace} w @param {number} at */
const workspaceBarHtml = (c, w, at) => barHtml({
  attr: ATTR.workspace, noun: WORKSPACE_NOUN, menu: MENU.workspace, at, list: c.workspaces,
  name: `<span class="ws-name">${escapeHtml(w.name)}</span>${w.mark}`,
  data: c.id === THIS_PC ? `data-ws="${escapeHtml(w.id)}"` : `data-slide-computer="${escapeHtml(c.id)}" data-slide-there="${escapeHtml(w.id)}"`,
  title: c.id === THIS_PC ? 'All workspaces' : `All workspaces on ${c.name}`,
  adds: c.id === THIS_PC ? NEW_HERE : 'New terminal',
});

/** The workspace being set up: it has no colour, menu or terminals yet. @param {SliderComputer} c @param {number} at */
const draftBarHtml = (c, at) => barHtml({
  attr: ATTR.workspace, noun: WORKSPACE_NOUN, menu: MENU.workspace, at, list: c.workspaces,
  name: `<span class="ws-name">${DRAFT.name}</span>`, data: '', title: 'All workspaces', adds: '',
});

/** What the workspace's + offers, as its row in the tree says. */
const NEW_HERE = 'New terminal, agent or team run here';

/**
 * The open workspace's terminals: this PC's as the list draws them, another computer's as its tree does.
 * @param {SliderComputer} c @param {LocalLook} look
 */
function paneHtml(c, look) {
  const ws = wsById(state.activeId) ?? state.remoteSpaces.find(w => w.id === state.activeId);
  if (!ws) return '';
  const rows = c.id === THIS_PC ? look.pane(ws) : remoteRowsHtml(ws);
  const from = ws.id !== drawnId ? slideFrom(moving) : '';
  if (ws.id !== drawnId) moving = 0;
  drawnId = ws.id;
  const slide = from && state.settings.interface.workspaceAnimation ? ` ${from}` : '';
  return `<div class="sl-pane${slide}" data-ws="${escapeHtml(ws.id)}"><div class="tab-tree">${rows}</div></div>`;
}

/**
 * The sliders and the open workspace, for the sidebar's list: the computers' row only once one is paired.
 * @param {LocalLook} look
 */
export function slidersHtml(look) {
  const computers = reachable();
  const at = whereNow(computers);
  const c = computers[at.pc];
  const w = c.workspaces[at.ws];
  const top = sliderComputers().length ? computerBarHtml(c, at.pc, computers) : '';
  if (w === DRAFT) {
    // The workspace gone to from here slides in, the one behind the page too.
    drawnId = '';
    return `<div class="sl-sliders">${top}${draftBarHtml(c, at.ws)}</div>`;
  }
  if (w) lastOpen.set(c.id, w.id);
  if (w && c.id === THIS_PC && isAgenticView(wsById(w.id))) {
    // Every workspace is in sight and a click away, so they need no row of arrows, and nothing slides.
    drawnId = w.id;
    moving = 0;
    return `<div class="sl-sliders">${top}</div><div class="sl-pane ag-balloons">${look.balloons()}</div>`;
  }
  // The mark after this PC's workspace's name is drawn as the list draws it.
  const shown = w && c.id === THIS_PC ? { ...w, mark: look.mark(/** @type {Workspace} */ (wsById(w.id))) } : w;
  const pane = shown ? paneHtml(c, look) : '';
  return `<div class="sl-sliders">${top}${shown ? workspaceBarHtml(c, shown, at.ws) : ''}</div>${pane}`;
}

/**
 * Opens one of a computer's workspaces: this PC's in front, another computer's as its Show here does.
 * @param {SliderComputer} c @param {string} id @param {number} dir which way the pane slides in
 */
function openWorkspace(c, id, dir) {
  if (id === DRAFT.id) return showNewWorkspacePage();
  moving = dir;
  if (c.id === THIS_PC) switchWorkspace(id);
  else showThere(c.id, id);
}

/** Opens a computer, at the workspace last open there. @param {SliderComputer} c @param {number} dir */
function openComputer(c, dir) {
  const id = c.workspaces.find(w => w.id === lastOpen.get(c.id))?.id ?? c.workspaces[0]?.id;
  if (id) openWorkspace(c, id, dir);
}

/** @param {number} dir */
function stepComputer(dir) {
  const computers = reachable();
  const from = whereNow(computers).pc;
  // A computer with no workspaces has nothing to open: the arrows pass it.
  for (let i = 1; i < computers.length; i++) {
    const c = computers[wrap(from + dir * i, computers.length)];
    if (c.workspaces.length) return openComputer(c, dir);
  }
}

/** @param {number} dir */
function stepWorkspace(dir) {
  const computers = reachable();
  const at = whereNow(computers);
  const c = computers[at.pc];
  if (c.workspaces.length > 1) openWorkspace(c, c.workspaces[wrap(at.ws + dir, c.workspaces.length)].id, dir);
}

/** Every computer, to open one; one that can't be reached greyed, then Add a computer. @param {HTMLElement} anchor */
function showComputers(anchor) {
  const computers = reachable();
  const now = computers[whereNow(computers).pc];
  showMenu([
    ...computers.map((c, i) => ({
      label: c.name, icon: c.icon, hint: `${c.workspaces.filter(w => w !== DRAFT).length}`, picked: c === now, disabled: !c.workspaces.length,
      action: () => openComputer(c, Math.sign(i - computers.indexOf(now))),
    })),
    ...offlineRows(),
    SEPARATOR, { label: 'Add a computer', icon: ICONS.plus, action: addComputer },
  ], anchor);
}

/** The open computer's workspaces, to open one; this PC's end with New workspace. @param {HTMLElement} anchor */
function showWorkspaces(anchor) {
  const computers = reachable();
  const at = whereNow(computers);
  const c = computers[at.pc];
  /** @type {import('./popups.js').MenuEntry[]} */
  const items = c.workspaces.filter(w => w !== DRAFT).map((w, i) => ({
    label: w.name, icon: showsWorkspaceDots() ? workspaceSwatch(w.color) : undefined, hint: w.hint, picked: i === at.ws,
    action: () => openWorkspace(c, w.id, Math.sign(i - at.ws)),
  }));
  if (c.id === THIS_PC) {
    if (items.length) items.push(SEPARATOR);
    items.push({ ...newWorkspaceRow(), picked: newWorkspaceInFront() });
  }
  showMenu(items, anchor);
}

/**
 * A row's +: a new workspace on the open computer, or a new terminal in the open workspace.
 * @param {HTMLElement} anchor @param {string} row
 */
function addFrom(anchor, row) {
  const computers = reachable();
  const at = whereNow(computers);
  const c = computers[at.pc];
  const w = c.workspaces[at.ws];
  if (row === MENU.computer) {
    if (c.id === THIS_PC) showNewWorkspacePage();
    else openNewWorkspaceThere(c.id, anchor);
  } else if (w) {
    if (c.id === THIS_PC) openNewMenu(anchor, w.id);
    else openNewTerminalThere(c.id, w.id, anchor);
  }
}

/**
 * The rows of arrows stay put while the terminals scroll, so the list's scrollbar starts under them.
 * @param {HTMLElement} list
 */
export const slidersHeight = list => /** @type {HTMLElement | null} */ (list.querySelector(':scope > .sl-sliders'))?.offsetHeight ?? 0;

/** A click on the sliders: an arrow, a name or a +. Returns whether it was theirs. @param {MouseEvent} e */
export function onSliderClick(e) {
  const el = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${ATTR.computer}], [${ATTR.workspace}], [${ATTR.menu}], [${ATTR.add}]`));
  if (!el) return false;
  const pc = el.getAttribute(ATTR.computer), ws = el.getAttribute(ATTR.workspace), menu = el.getAttribute(ATTR.menu);
  const add = el.getAttribute(ATTR.add);
  if (add) addFrom(el, add);
  else if (pc) stepComputer(Number(pc));
  else if (ws) stepWorkspace(Number(ws));
  else if (menu === MENU.computer) showComputers(el);
  else showWorkspaces(el);
  return true;
}

/**
 * What a right click on a slider's row is on: anywhere on the row is its name, so the row's menu opens
 * (research/mockups/workspace-bar-hover); its + is its own. Null off the rows.
 * @param {MouseEvent} e
 * @returns {Element | null}
 */
export function barMenuTarget(e) {
  const t = targetOf(e);
  const bar = t.closest('.sl-bar');
  return bar && !t.closest('.sl-new') ? bar.querySelector('.sl-picker') : null;
}

/**
 * A right-click on another computer's name or workspace in the sliders: their menus, as the tree's rows have them
 * (this PC's are the list's own: data-machine, data-ws). Returns whether it was theirs.
 * @param {MouseEvent} e
 */
export function onSliderMenu(e) {
  const el = /** @type {HTMLElement | null} */ ((barMenuTarget(e) ?? targetOf(e)).closest('[data-slide-computer]'));
  const pc = el?.dataset.slideComputer;
  if (!el || !pc) return false;
  if (el.dataset.slideThere) openWorkspaceMenuThere(pc, el.dataset.slideThere, e);
  else openComputerMenu(pc, e);
  return true;
}
