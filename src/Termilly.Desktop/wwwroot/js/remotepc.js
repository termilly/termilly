// @ts-check
// Other Termilly computers (Features/RemotePcs.cs): each paired computer, its workspaces and their terminals, as a
// tree in the sidebar's list under This PC (js/sidebar.js draws it there; until one is paired, Remote offers Add a
// computer), each with its kind's icon (js/machines.js). A terminal opened from it is a pane here that shows the one there live
// (what it shows, then what it prints) and types into it, with the computer's name in its title. Pairing takes the
// other computer's address and the code its Settings › Remote › Pair a computer shows; what may be typed is up to it.

import { PAGE, HOST } from './protocol.js';
import { send, request, onHost } from './host.js';
import { state, on, emit, EVENTS, ACTIVITY, WORKSPACE_COLORS, tabsOf, wsById, activityChanged } from './store.js';
import { newTab, focusTab, closeTab, switchWorkspace, renderWorkspace, renderAll } from './panes.js';
import { flashFromSidebar } from './arrived.js';
import { setVirtualInput } from './terminals.js';
import { escapeHtml, cssColor, ICONS, activityHtml, MINI_ACTIVITY, badgeHtml } from './ui.js';
import { modal, FORM_DIALOG, confirmDialog } from './dialogs.js';
import { showMenu, SEPARATOR } from './popups.js';
import { byId, targetOf, WORKSPACE_LIST_ID } from './dom.js';
import { showToast, TOAST } from './toasts.js';
import { FOLDER_PATH, SETTING_VALUES, AGENT_STATE } from './constants.js';
import { showAtSize } from './phone.js';
import { setDockWorkspaces } from './dock.js';
import { computerRows, offlineRow, stateOfTerminals, workspaceHint } from './workspacelist.js';
import { kindOf, kindMenu, machineIcon } from './machines.js';
import { addComputer } from './addcomputer.js';
import { openWaits } from './remoteopens.js';
import { reconnects, REACH } from './remotelost.js';

/** @typedef {import('./protocol.js').PcView} Pc */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** A computer's state, as its phone app gets it (js/phone.js snapshot): what the tree shows of it. */
/** Where a terminal's files are there: an SSH host it reaches (by name) or its own disk, and its shell's folder. */
/** @typedef {{ ssh: boolean, place: string | null, cwd: string }} PcFiles */
/** A shell, agent or host a computer offers to open a terminal on (js/phonemanage.js placesForPhone there). */
/** @typedef {{ id: string, name: string, source?: string | null, icon?: string | null }} PcPlace */
/** @typedef {{ opening?: boolean, closing?: boolean, places?: PcPlace[], os?: string, device?: string, workspaces: { id: string, name: string, color: string, cwd?: string | null }[], terminals: { id: string, ws: string, title: string, badge?: string, icon?: string, prompts?: boolean, sizedBy?: { label: string, computer: boolean } | null, cols?: number | null, rows?: number | null, activity?: string | null, hint?: string | null, files?: PcFiles | null }[] }} PcState */

/** A virtual terminal's kind (tab.virtual): another computer's. */
export const PC_KIND = 'pc';
/** A computer's icon: its kind's (desktop, laptop, server, cloud). @param {Pc} pc */
const iconOf = pc => machineIcon(kindOf(pc.id, stateOf(pc).device));
/** What the tree's rows do (data-pc-*). */
const ROW = Object.freeze({ computer: 'pcComputer', workspace: 'pcWorkspace', terminal: 'pcTerminal', add: 'pcAdd' });
/** What's asked of a computer (js/phonemanage.js there). */
const MANAGE = Object.freeze({ open: 'open', close: 'close', newWorkspace: 'newWorkspace', closeWorkspace: 'closeWorkspace', usage: 'usage' });
/** A terminal's size before it's been fitted. */
const START_SIZE = Object.freeze({ cols: 120, rows: 30 });

/** @type {Pc[]} */
let pcs = [];
/** Folded computers and workspaces (all open to start). */
const folded = new Set();

/** What a computer last said it has; nothing while Termilly there is still starting. @param {Pc} pc @returns {Partial<PcState>} */
function saidBy(pc) {
  try {
    return pc.state ? JSON.parse(pc.state) : {};
  } catch {
    return {};
  }
}

/** @param {Pc} pc @returns {PcState} */
const stateOf = pc => ({ workspaces: [], terminals: [], ...saidBy(pc) });

/** Copy to's stand-ins for the computers' terminals (js/copyto.js), by their ids, so a choice stays the same one. */
/** @type {Map<string, Tab>} */
const standIns = new Map();

/** The system a computer says it runs (its state's os), whose folders start at drives. */
const WINDOWS_OS = 'windows';

/**
 * A computer's terminal as Copy to lists it: an id the host routes to that computer, its name, and where its files
 * are (Tab.pcFiles).
 * @param {Pc} pc
 * @param {PcState} s
 * @param {PcState['terminals'][number]} t
 * @param {PcFiles} files
 * @returns {Tab}
 */
function standIn(pc, s, t, files) {
  const id = `pc:${pc.id}:${t.id}`;
  const windows = s.os === WINDOWS_OS;
  const tab = standIns.get(id) ?? /** @type {Tab} */ (/** @type {unknown} */ ({ id, wsId: null, profile: '', tags: [] }));
  tab.name = t.title;
  tab.pcFiles = {
    pcId: pc.id, pc: pc.name, machine: `${pc.id}:${files.ssh ? files.place : ''}`,
    place: files.ssh ? `${files.place} on ${pc.name}` : pc.name,
    root: files.ssh || !windows ? '/' : FOLDER_PATH.drives, caseless: !files.ssh && windows, cwd: files.cwd,
  };
  standIns.set(id, tab);
  return tab;
}

/**
 * The paired computers' terminals Copy to can copy into, by workspace (named with the computer): the ones whose
 * files they share, while they're reachable.
 * @returns {{ name: string, tabs: Tab[] }[]}
 */
export function fileTargets() {
  return pcs.filter(pc => pc.online).flatMap(pc => {
    const s = stateOf(pc);
    return s.workspaces.map(ws => ({
      name: `${ws.name} · ${pc.name}`,
      tabs: s.terminals.filter(t => t.ws === ws.id && t.files).map(t => standIn(pc, s, t, /** @type {PcFiles} */ (t.files))),
    })).filter(g => g.tabs.length);
  });
}

/** A computer's terminal Copy to listed, by its id. @param {string} id */
export const fileTarget = id => standIns.get(id);

/** Its terminals open here, each watching its terminal there: tab id to the workspace it's in. */
/** @type {Map<string, string>} */
const watching = new Map();
/** This PC's workspace to come back to when a computer's last terminal here closes. */
/** @type {string | null} */
let lastLocal = null;

/**
 * One of a computer's workspaces, here: where its terminals open, each of its workspaces in a space of its own (not
 * listed with this PC's; the tree lists them). Named and coloured as it is there.
 * @param {Pc} pc
 * @param {string} wsId its workspace there
 * @returns {Workspace}
 */
function spaceOf(pc, wsId) {
  const there = stateOf(pc).workspaces.find(w => w.id === wsId);
  let ws = state.remoteSpaces.find(w => w.remote === pc.id && w.remoteWs === wsId);
  if (!ws) {
    ws = { id: `pc-${pc.id}-${wsId}`, name: there?.name ?? pc.name, color: there?.color ?? WORKSPACE_COLORS[0], cwd: null, focusId: null, root: null, remote: pc.id, remoteWs: wsId };
    state.remoteSpaces.push(ws);
    renderWorkspace(ws);
  }
  return ws;
}

/** Shows a computer's workspace here, remembering this PC's one to come back to. @param {Workspace} ws */
function showSpace(ws) {
  if (state.workspaces.some(w => w.id === state.activeId)) lastLocal = state.activeId;
  switchWorkspace(ws.id);
}

/**
 * The computer's terminal shown here now (its workspace in front, it in focus): its row is the selected one.
 * @param {Pc} pc
 * @param {string} pane
 */
function inFront(pc, pane) {
  const ws = state.remoteSpaces.find(w => w.remote === pc.id && w.id === state.activeId);
  return !!ws && state.tabs.get(ws.focusId ?? '')?.virtual?.pane === pane;
}

/** A terminal's activity there (busy, waiting), as this PC's sidebar shows its own. @param {PcState['terminals'][number]} t */
const activityOfRemote = t => (t.activity && Object.values(ACTIVITY).includes(/** @type {any} */ (t.activity))
  ? activityHtml({ kind: /** @type {any} */ (t.activity === ACTIVITY.percent ? ACTIVITY.spin : t.activity), title: t.hint ?? '' }, MINI_ACTIVITY) : '');

/** A row's chevron: turned down while the rows below it show (css/sidebar.css). */
const CHEV_HTML = `<span class="ws-chev">${ICONS.rowChevron}</span>`;

/** A workspace's terminals there, as this PC's terminals are listed. @param {Pc} pc @param {PcState['terminals']} terms */
const terminalsHtml = (pc, terms) => terms.map(t => `<button class="tab-row${inFront(pc, t.id) ? ' focused' : ''}" data-pc-terminal="${escapeHtml(pc.id)}" data-pane="${escapeHtml(t.id)}">
  ${badgeHtml({ icon: t.icon ?? '' })}<span class="name">${escapeHtml(t.title)}</span><span class="chips">${activityOfRemote(t)}</span></button>`).join('');

/**
 * A computer's workspaces, each with its terminals unless folded. With the sidebar's filter on (`keeps`), only the
 * terminals it keeps, and no workspace without one.
 * @param {Pc} pc @param {PcState} s @param {KeepsTerminal | null} keeps
 */
const workspacesHtml = (pc, s, keeps) => s.workspaces.map(w => {
  const key = `${pc.id}/${w.id}`;
  const terms = s.terminals.filter(t => t.ws === w.id && (!keeps || keeps(t)));
  if (keeps && !terms.length) return '';
  const open = !folded.has(key);
  const active = terms.some(t => inFront(pc, t.id));
  return `<div class="ws-item"><button class="ws-row mc-ws${active ? ' active' : ''}${open ? ' open' : ''}" data-pc-workspace="${escapeHtml(key)}" style="--ws-color:${cssColor(w.color)}" aria-expanded="${open}">${CHEV_HTML}<span class="ws-dot" style="background:${cssColor(w.color)}"></span>
    <span class="mc-name">${escapeHtml(w.name)}</span></button>${open && terms.length ? `<div class="tab-tree">${terminalsHtml(pc, terms)}</div>` : ''}</div>`;
}).join('');

/**
 * A paired computer in the sidebar's tree: its row (its kind's icon, offline greyed), then its workspaces while it's
 * reachable and unfolded. Filtered (`keeps`), a computer with no terminal kept is left out.
 * @param {Pc} pc
 * @param {KeepsTerminal | null} keeps
 */
function computerHtml(pc, keeps) {
  const s = stateOf(pc);
  const spaces = workspacesHtml(pc, s, keeps);
  if (keeps && !spaces) return '';
  const open = pc.online && !folded.has(pc.id);
  const head = `<button class="ws-row mc-row${open ? ' open' : ''}${pc.online ? '' : ' offline'}" data-pc-computer="${escapeHtml(pc.id)}" aria-expanded="${open}" title="${escapeHtml(`${pc.name} · ${pc.address}${pc.online ? '' : ` · ${pc.error ?? 'offline'}`}`)}">
    ${CHEV_HTML}<span class="mc-icon">${iconOf(pc)}</span><span class="mc-name">${escapeHtml(pc.name)}</span>
    ${pc.online ? '' : '<span class="mc-off">offline</span>'}</button>`;
  return `<div class="mc-item">${head}${open ? `<div class="mc-tree">${spaces}</div>` : ''}</div>`;
}

/** A paired computer's terminal, as that computer lists it. @typedef {PcState['terminals'][number]} RemoteTerminal */
/** Whether the sidebar's filter keeps one (js/sidebarfilter.js). @typedef {(t: RemoteTerminal) => boolean} KeepsTerminal */

/** The terminals on the reachable paired computers, each with its computer. */
export const remoteTerminalsByComputer = () => pcs.filter(pc => pc.online).flatMap(pc => {
  const s = stateOf(pc); // read once: it is the computer's whole state
  return s.terminals.map(t => ({ pc, t, workspace: s.workspaces.find(w => w.id === t.ws)?.name ?? '' }));
});
/** Those terminals alone. */
export const remoteTerminals = () => remoteTerminalsByComputer().map(r => r.t);

/** What each terminal on the reachable paired computers is doing (its sidebar row's spinner or dot), for the window bar. */
export const remoteActivities = () => pcs.filter(pc => pc.online).flatMap(pc => stateOf(pc).terminals.map(t => t.activity ?? null));

/** The paired computers: which, and whether each is reached now. */
export const computersNow = () => pcs.map(({ id, name, online }) => ({ id, name, online }));

/** What a computer and its agents use (js/usagereport.js, as JSON), or null when it can't say. @param {string} id @returns {Promise<string | null>} */
export const askUsage = async id => (await request(PAGE.pcManage, { id, args: { action: MANAGE.usage } }))?.usage ?? null;

/** Shows a computer's terminal here. @param {string} pcId @param {string} pane */
export function openTerminalThere(pcId, pane) {
  const pc = pcs.find(p => p.id === pcId);
  if (pc) openTerminal(pc, pane);
}

/** How many computers are paired: with any, the sidebar lists workspaces by computer. */
export const pairedCount = () => pcs.length;

/**
 * The paired computers' trees, and adding another, for the sidebar's list under This PC.
 * @param {KeepsTerminal | null} [keeps] the sidebar's filter, while one is on
 */
export const computersHtml = (keeps = null) => pcs.map(pc => computerHtml(pc, keeps)).join('')
  + `<button class="tab-row mc-add" data-pc-add>${ICONS.plus}<span class="name">Add a computer</span></button>`;

/**
 * A workspace as the sidebar's sliders show it (js/sidebarslider.js): its name and colour, whether an agent there needs
 * the user, what its row in a list says after its name, and the activity mark after its name.
 * @typedef {{ id: string, name: string, color: string, needs: boolean, hint: string, mark: string }} SliderWorkspace
 */
/**
 * A computer as the sidebar's sliders show it: an offline one has no workspaces.
 * @typedef {{ id: string, name: string, icon: string, online: boolean, workspaces: SliderWorkspace[] }} SliderComputer
 */

/** The mark after a computer's workspace: one of its terminals needing the user before one working. @param {RemoteTerminal[]} terms */
const markThere = terms => {
  const t = terms.find(x => x.activity === ACTIVITY.needs) ?? terms.find(x => x.activity === ACTIVITY.spin || x.activity === ACTIVITY.percent);
  return t ? activityOfRemote(t) : '';
};

/** @param {Pc} pc @returns {SliderComputer} */
function sliderComputer(pc) {
  const s = stateOf(pc);
  const workspaces = pc.online ? s.workspaces.map(w => {
    const terms = s.terminals.filter(t => t.ws === w.id);
    const now = stateOfTerminals(terms);
    return { id: w.id, name: w.name, color: w.color, needs: now === AGENT_STATE.needsInput, hint: workspaceHint(now, terms.length), mark: markThere(terms) };
  }) : [];
  return { id: pc.id, name: pc.name, icon: iconOf(pc), online: pc.online, workspaces };
}

/** The paired computers, for the sidebar's sliders. */
export const sliderComputers = () => pcs.map(sliderComputer);
/** The paired computers that can't be reached, as greyed rows of a list. */
export const offlineRows = () => pcs.filter(pc => !pc.online).map(pc => offlineRow(pc, iconOf(pc)));

/**
 * The terminals a computer's workspace shown here has there, as the tree lists them (a click opens one here).
 * @param {Workspace} ws one of state.remoteSpaces
 * @param {KeepsTerminal | null} keeps the sidebar's filter, while one is on
 */
export const remoteRowsHtml = (ws, keeps) => remoteRowsThere(ws.remote ?? '', ws.remoteWs ?? '', keeps);

/**
 * The terminals one of a computer's workspaces has there, as the tree lists them; '' when it has none (or none kept).
 * @param {string} pcId
 * @param {string} wsId its workspace there
 * @param {KeepsTerminal | null} keeps
 */
export function remoteRowsThere(pcId, wsId, keeps) {
  const pc = pcs.find(p => p.id === pcId);
  if (!pc?.online) return '';
  return terminalsHtml(pc, stateOf(pc).terminals.filter(t => t.ws === wsId && (!keeps || keeps(t))));
}

/**
 * Puts a computer's workspace in front here, as its Show here does.
 * @param {string} pcId
 * @param {string} wsId its workspace there
 */
export function showThere(pcId, wsId) {
  const pc = pcs.find(p => p.id === pcId);
  if (pc?.online) showSpace(spaceOf(pc, wsId));
}

/** A computer's menu, as its row in the tree has it. @param {string} pcId @param {MouseEvent} e */
export function openComputerMenu(pcId, e) {
  const pc = pcs.find(p => p.id === pcId);
  if (pc) computerMenu(pc, e);
}

/** A computer's workspace's menu, as its row in the tree has it. @param {string} pcId @param {string} wsId @param {MouseEvent} e */
export function openWorkspaceMenuThere(pcId, wsId, e) {
  const pc = pcs.find(p => p.id === pcId);
  if (pc) workspaceMenuThere(pc, wsId, { x: e.clientX, y: e.clientY });
}

/**
 * A new terminal in a computer's workspace, from the sliders' +: its shells, or why it can't.
 * @param {string} pcId @param {string} wsId @param {HTMLElement} anchor
 */
export function openNewTerminalThere(pcId, wsId, anchor) {
  const pc = pcs.find(p => p.id === pcId);
  if (!pc) return;
  showMenu(refusal(pc, stateOf(pc).opening) ? [newTerminalItem(pc, wsId)] : placesNow(pc, wsId), anchor);
}

/**
 * A new workspace on a computer, from the sliders' +: at once, or why it can't.
 * @param {string} pcId @param {HTMLElement} anchor
 */
export function openNewWorkspaceThere(pcId, anchor) {
  const pc = pcs.find(p => p.id === pcId);
  if (!pc) return;
  if (refusal(pc, stateOf(pc).opening)) showMenu([newWorkspaceItem(pc)], anchor);
  else newWorkspaceThere(pc);
}

/** Draws the computers again, in the sidebar's list. */
const redraw = () => emit(EVENTS.computers);

// Minimal hides the sidebar, so its dock lists the computers' workspaces too, with what the tree's rows and menus do.
setDockWorkspaces(() => computerRows(pcs, {
  computer: id => pcs.find(pc => pc.id === id), stateOf, iconOf, open: openTerminal, inFront,
  newWorkspace: newWorkspaceItem, newTerminal: newTerminalItem, showHere: showHereItem,
}));

/**
 * Opens another computer's terminal in a pane here (the one already open, if there is one).
 * @param {Pc} pc
 * @param {string} pane
 * @returns {Tab} the pane it is in
 */
function openTerminal(pc, pane) {
  const t = stateOf(pc).terminals.find(x => x.id === pane);
  const open = [...state.tabs.values()].find(x => x.virtual?.kind === PC_KIND && x.virtual.client === pc.id && x.virtual.pane === pane);
  const ws = open ? wsById(open.wsId) ?? spaceOf(pc, t?.ws ?? '') : spaceOf(pc, t?.ws ?? '');
  showSpace(ws);
  if (open) {
    focusTab(open);
    return open;
  }
  return newTab({ wsId: ws.id, name: `${t?.title ?? 'Terminal'} · ${pc.name}`, virtual: { kind: PC_KIND, client: pc.id, pane, cols: t?.cols ?? START_SIZE.cols, rows: t?.rows ?? START_SIZE.rows, icon: t?.icon ?? null, prompts: !!t?.prompts } });
}

/**
 * Its terminals open here take what runs in them there (Claude Code starting or exiting changes their badge) and
 * whether their Prompt history may be opened, as each computer's new state comes.
 */
function followTerminals() {
  for (const tab of state.tabs.values()) {
    const v = tab.virtual;
    const pc = v?.kind === PC_KIND ? pcs.find(p => p.id === v.client) : null;
    const t = pc ? stateOf(pc).terminals.find(x => x.id === v?.pane) : null;
    if (!v || !t) continue;
    // Drawn at the size it has there: that size changed there.
    if (tab.phoneSize && (keepsTheirs(tab) || paused.has(tab.id))) drawAtTheirSize(tab);
    const icon = t.icon || v.icon, prompts = !!t.prompts;
    if (icon === v.icon && prompts === !!v.prompts) continue;
    Object.assign(v, { icon, prompts });
    activityChanged(tab, true);
  }
}

// ---- Whose size: this computer's, or the other's ----
//
// Settings › Remote › Size of remote terminals says how they're drawn here. Fit local window: the one there takes this
// one's size while it's on screen here (its tab in front, the window not minimized), and its own again when it isn't.
// Keep remote size (the default): it's drawn here at the size it has there, smaller to fit. When that computer takes it back
// (its Take back), it's drawn at its own size here under Paused, until Resume.

/** Its terminals here the other computer took back, and who has each now (none: that computer): paused until Resume. */
/** @type {Map<string, string | null | undefined>} */
const paused = new Map();
/** The size each last told the other computer ("cols x rows", "0 x 0" for none), so it isn't told twice. */
/** @type {Map<string, string>} */
const told = new Map();
/** How long after it's drawn at another size its screen is asked for again (the program there has redrawn by then). */
const REDRAWN_MS = 250;
/** The paused screen over a terminal. */
const PAUSED_CLASS = 'pc-paused';

/** Its terminals here whose Fit here was clicked: they give this pane's size, whatever Settings › Remote says. */
/** @type {Set<string>} */
const fittedHere = new Set();

/**
 * Its terminal here keeps the other computer's size: Settings › Remote says so, and its Fit here wasn't clicked.
 * @param {Tab} tab
 */
const keepsTheirs = tab => state.settings.phone?.pcSize === SETTING_VALUES.pcSize.keep && !fittedHere.has(tab.id);

/**
 * The size its terminal here gives the one there: this one's, while it fits this computer, isn't paused and is on
 * screen; none otherwise.
 * @param {Tab} tab
 */
function sizeToGive(tab) {
  const term = tab.view?.term;
  const gives = !!term && !keepsTheirs(tab) && !paused.has(tab.id) && onScreen(tab) && !document.hidden;
  return gives && term ? { cols: term.cols, rows: term.rows } : { cols: 0, rows: 0 };
}

/**
 * Draws its terminal here as it should be now (at this pane's size, or at the size it has there), and tells the other
 * computer the size it gives, if that changed.
 * @param {Tab} tab
 */
function settleSize(tab) {
  const v = tab.virtual;
  if (v?.kind !== PC_KIND || !tab.view?.term) return;
  if (keepsTheirs(tab) && paused.has(tab.id)) resume(tab); // it never gives its size: nothing to resume
  if (keepsTheirs(tab) || paused.has(tab.id)) drawAtTheirSize(tab);
  else if (tab.phoneSize) showAtSize(tab, null);
  const size = sizeToGive(tab), key = `${size.cols} x ${size.rows}`;
  if (told.get(tab.id) === key) return;
  told.set(tab.id, key);
  send(PAGE.pcSize, { tab: tab.id, ...size });
  // What it showed came at its old size there: what it shows, again, once it has redrawn at this one.
  if (size.cols) setTimeout(() => send(PAGE.pcRefresh, { tab: tab.id }), REDRAWN_MS);
}

/** Its terminal here at the size it has there, as that computer last said. @param {Tab} tab */
function drawAtTheirSize(tab) {
  const v = tab.virtual, pc = pcs.find(p => p.id === v?.client);
  const t = pc ? stateOf(pc).terminals.find(x => x.id === v?.pane) : null;
  if (!pc || !t?.cols || !t.rows) return;
  // A phone (or another computer) has it there: drawn here as it's drawn there, in its phone, with who has it.
  const who = t.sizedBy ?? { label: '', computer: true }; // its own size there: nothing to say, unless it's shrunk
  // Its own size there, not paused: Fit here, shown while that size is drawn shrunk here.
  const offers = !who.label && !paused.has(tab.id);
  if (tab.phoneSize?.cols === t.cols && tab.phoneSize.rows === t.rows && tab.sizedBy?.label === who.label && !!tab.fitHere === offers) return;
  const fitHere = offers ? { text: `Drawn at ${pc.name}’s size`, run: () => fitHereNow(tab) } : undefined;
  showAtSize(tab, { cols: t.cols, rows: t.rows }, { ...who, takeBack: false, fitHere }); // taken back there, not here
  // What it printed for that size came before it was drawn at it here: what it shows, again, once drawn.
  setTimeout(() => send(PAGE.pcRefresh, { tab: tab.id }), REDRAWN_MS);
}

/**
 * Fit here: its terminal there takes this pane's size from now on, as with Fit local window, until it closes here.
 * @param {Tab} tab
 */
function fitHereNow(tab) {
  fittedHere.add(tab.id);
  settleSize(tab);
}

/**
 * Whether its terminal here is on screen: its tab in front in its pane, its workspace the one shown (the others are
 * hidden, not taken out).
 * @param {Tab} tab
 */
function onScreen(tab) {
  const body = tab.view?.body;
  if (!body?.isConnected) return false;
  return typeof body.checkVisibility === 'function' ? body.checkVisibility({ visibilityProperty: true }) : body.getClientRects().length > 0;
}

/** Tabs by the pane body they're drawn in, for the observer below. */
/** @type {WeakMap<Element, Tab>} */
const bodies = new WeakMap();
// A terminal here comes on screen or goes off it (another tab in its pane in front, its pane resized away).
const seen = new IntersectionObserver(entries => {
  for (const e of entries) {
    const tab = bodies.get(e.target);
    if (tab) settleSize(tab);
  }
});
/** Each of its terminals here, settled again (the window came or went, Settings changed). */
const settleAll = () => { for (const id of watching.keys()) { const tab = state.tabs.get(id); if (tab) settleSize(tab); } };
document.addEventListener('visibilitychange', settleAll);
for (const event of [EVENTS.settings, EVENTS.workspaces, EVENTS.focus]) on(event, () => requestAnimationFrame(settleAll)); // once drawn

/**
 * Its terminal there has another size now (that computer took it back, or another phone or computer has it): paused
 * here (drawn at the size it has there) until Resume, which gives it this computer's size again.
 * @param {Tab} tab
 * @param {string | null | undefined} by who has it now (none: that computer)
 */
function pause(tab, by) {
  const body = tab.view?.body;
  if (!body) return;
  paused.set(tab.id, by);
  told.delete(tab.id); // it has no size from here now
  body.querySelector(`:scope > .${PAUSED_CLASS}`)?.remove();
  const name = pcs.find(p => p.id === tab.virtual?.client)?.name ?? 'That computer';
  const why = by ? `${escapeHtml(by)} now sets the size of this remote terminal.` : `${escapeHtml(name)} took back its local terminal.`;
  body.insertAdjacentHTML('beforeend', `<div class="${PAUSED_CLASS}"><p><b>Paused.</b> ${why}</p><button class="btn small primary" title="The remote terminal follows this window again">Resume</button></div>`);
  body.querySelector(`:scope > .${PAUSED_CLASS} button`)?.addEventListener('click', () => resume(tab));
  settleSize(tab);
}

/** @param {Tab} tab */
function resume(tab) {
  paused.delete(tab.id);
  tab.view?.body.querySelector(`:scope > .${PAUSED_CLASS}`)?.remove();
  told.delete(tab.id);
  settleSize(tab);
}

/** The cover over a remote terminal whose connection is gone. */
const LOST_CLASS = 'pc-lost';

/** Starts watching its terminal there, at no size yet: settleSize gives its own once it's on screen. @param {Tab} tab */
function watch(tab) {
  const v = tab.virtual;
  if (!v) return;
  told.set(tab.id, '0 x 0');
  send(PAGE.pcWatch, { id: v.client, tab: tab.id, pane: v.pane, cols: 0, rows: 0 });
}

/** Whether a lost terminal's computer is back, and still has it. @param {string} id its tab here */
function reachOf(id) {
  const v = state.tabs.get(id)?.virtual;
  const pc = pcs.find(p => p.id === v?.client);
  const there = pc?.online ? saidBy(pc).terminals : null;
  if (!there) return REACH.away;
  return there.some(t => t.id === v?.pane) ? REACH.back : REACH.closed;
}

/** Its terminals here that lost their connection, until their computer is back. */
const lostOnes = reconnects({
  reach: reachOf,
  again: id => {
    const tab = state.tabs.get(id);
    if (!tab) return;
    watch(tab);
    settleSize(tab);
  },
});

/**
 * A remote terminal lost its connection to its local terminal (or never had it): a message over it, so it doesn't look
 * alive, until it's connected again.
 * @param {Tab} tab
 * @param {string} error
 */
function lost(tab, error) {
  const body = tab.view?.body;
  if (!body) return;
  for (const cover of body.querySelectorAll(`:scope > .${PAUSED_CLASS}, :scope > .${LOST_CLASS}`)) cover.remove();
  body.insertAdjacentHTML('beforeend', `<div class="${LOST_CLASS}"><p></p><button class="btn small primary">Close terminal</button></div>`);
  body.querySelector(`:scope > .${LOST_CLASS} button`)?.addEventListener('click', () => closeTab(tab));
  lostWhy.set(tab.id, error);
  lostOnes.add(tab.id);
  sayLost(tab);
}

/** Why each lost one was lost, as the host said. */
/** @type {Map<string, string>} */
const lostWhy = new Map();

/** What a lost terminal's message says now: why, and whether it comes back. @param {Tab} tab */
function sayLost(tab) {
  const text = tab.view?.body.querySelector(`:scope > .${LOST_CLASS} p`);
  if (!text) return;
  const name = pcs.find(p => p.id === tab.virtual?.client)?.name;
  const why = lostWhy.get(tab.id) ?? '';
  if (!name) text.textContent = why; // not paired any more
  else if (reachOf(tab.id) === REACH.closed) text.textContent = `This terminal was closed on ${name}.`;
  else text.textContent = `${why} It reconnects when ${name} is online.`;
}

/** The computers changed: the lost terminals of those that are back connect again, the others say how they stand. */
function followLost() {
  lostOnes.check();
  for (const id of lostOnes.ids()) {
    const tab = state.tabs.get(id);
    if (tab) sayLost(tab);
  }
}

/** A lost terminal is connected again: its message goes, and one that was paused still is. @param {Tab} tab */
function backAgain(tab) {
  lostWhy.delete(tab.id);
  tab.view?.body.querySelector(`:scope > .${LOST_CLASS}`)?.remove();
  if (paused.has(tab.id)) pause(tab, paused.get(tab.id));
}

onHost(HOST.pcLost, m => {
  const tab = state.tabs.get(m.tab);
  if (tab) lost(tab, m.error);
});

onHost(HOST.pcPaused, m => {
  const tab = state.tabs.get(m.tab);
  if (tab) pause(tab, m.by);
});

// Its terminal here is opened: it starts watching there (at no size yet: it gives its own once it's on screen), and
// tells its size as it changes.
on(EVENTS.terminalOpened, (/** @type {Tab} */ tab) => {
  const v = tab.virtual;
  const term = tab.view?.term;
  if (v?.kind !== PC_KIND || !term || !tab.view) return;
  tab.noHistory = true;
  watching.set(tab.id, tab.wsId);
  watch(tab);
  bodies.set(tab.view.body, tab);
  seen.observe(tab.view.body);
  term.onResize(() => settleSize(tab));
  settleSize(tab);
});
/**
 * Its terminals closed here since: the other computer stops showing them at this one's size, and a computer whose
 * last terminal here closed loses its workspace, this PC's coming back. (Closing a terminal sends the workspaces
 * event, not one of its own.)
 */
function closedHere() {
  /** @type {Set<string>} */
  const left = new Set();
  for (const [id, wsId] of [...watching].filter(([id]) => !state.tabs.has(id))) {
    watching.delete(id);
    for (const kept of [paused, told, fittedHere, lostOnes, lostWhy]) kept.delete(id);
    left.add(wsId);
    send(PAGE.pcUnwatch, { tab: id });
  }
  const empty = state.remoteSpaces.filter(w => left.has(w.id) && !tabsOf(w).length);
  if (!empty.length) return;
  for (const ws of empty) state.remoteSpaces.splice(state.remoteSpaces.indexOf(ws), 1);
  renderAll();
  if (empty.some(w => w.id === state.activeId)) switchWorkspace(lastLocal && state.workspaces.some(w => w.id === lastLocal) ? lastLocal : state.workspaces[0]?.id ?? '');
}
on(EVENTS.workspaces, closedHere);
// Which of its terminals is in front here: the tree marks it.
on(EVENTS.focus, redraw);

/**
 * What a terminal sends by itself, not typed: answers to the shell's questions (where the cursor is, what terminal it
 * is, what colours) and reports (focus, the mouse). The other computer's terminal answers those already; from here
 * they'd reach its shell as junk ("3R[1;25R" typed at the prompt), so only typing goes through (as phone/terminal.js).
 */
const AUTOMATIC = /^\x1b(?:\[\??[\d;]*[cnRIO]|\[[<M]|\][\s\S]*(?:\x07|\x1b\\)$|P[\s\S]*\x1b\\$)/;
setVirtualInput(PC_KIND, (tab, data) => { if (!AUTOMATIC.test(data)) send(PAGE.pcInput, { tab: tab.id, data }); });

onHost(HOST.pcOutput, m => {
  const tab = state.tabs.get(m.tab);
  const term = tab?.view?.term;
  if (!term) return;
  if (lostOnes.connected(m.tab)) {
    term.write('\x1bc'); // a full-screen program may have started or ended there meanwhile: its modes start afresh
    backAgain(tab);
  }
  term.write(m.screen ? `\x1b[H\x1b[2J\x1b[3J${m.data}` : m.data);
});
onHost(HOST.pcRefused, m => showToast({ text: m.error, state: TOAST.failed }));
onHost(HOST.pcList, m => {
  pcs = m.items;
  followTerminals();
  followNames();
  followLost();
  showAwaited();
  redraw();
});
onHost(HOST.pcAdded, () => {});

/** Each computer's workspace here keeps the name and colour it has there, as they change. */
function followNames() {
  for (const ws of state.remoteSpaces) {
    const pc = pcs.find(p => p.id === ws.remote);
    const there = pc && stateOf(pc).workspaces.find(w => w.id === ws.remoteWs);
    if (!there || (there.name === ws.name && there.color === ws.color)) continue;
    ws.name = there.name;
    ws.color = there.color;
    emit(EVENTS.workspaces);
  }
}

/**
 * Asks a computer to do something there; what it answers shows only when it refused.
 * @param {Pc} pc
 * @param {Record<string, unknown>} args
 */
async function manage(pc, args) {
  const answer = await request(PAGE.pcManage, { id: pc.id, args });
  if (answer?.error) showToast({ text: answer.error, state: TOAST.failed });
  return answer;
}

/** Terminals asked for on computers from their empty workspaces here, shown here once each computer lists its own. */
const waits = openWaits();

/**
 * What one of a computer's workspaces here offers to open (js/emptyworkspace.js): its shells, agents and hosts, or why
 * none, and that workspace's folder there. A shell the computer found says no source, as this PC's do.
 * @param {string} pcId
 * @param {string} [wsId] its workspace there
 * @returns {{ name: string, folder: string | null, places: PcPlace[], why: string | null }}
 */
export function computerOffer(pcId, wsId) {
  const pc = pcs.find(p => p.id === pcId);
  if (!pc) return { name: '', folder: null, places: [], why: null };
  const s = stateOf(pc);
  const there = s.workspaces.find(w => w.id === wsId);
  const folder = there?.cwd ?? null;
  if (!pc.online || !saidBy(pc).workspaces) return { name: pc.name, folder, places: [], why: `${pc.name} is offline.` };
  // Closed there since it was shown here: nothing opens in it.
  if (wsId && !there) return { name: pc.name, folder, places: [], why: `This workspace was closed on ${pc.name}.` };
  const why = refusal(pc, s.opening) ?? null;
  return { name: pc.name, folder, places: why ? [] : (s.places ?? []).map(p => ({ ...p, source: p.source || null })), why };
}

/**
 * Opens a terminal on a computer, on one of its places, in one of its workspaces there, then shows it here (in that
 * workspace's space).
 * @param {string} pcId
 * @param {string} placeId
 * @param {string} wsId its workspace there
 */
export async function openThere(pcId, placeId, wsId) {
  const pc = pcs.find(p => p.id === pcId);
  if (!pc) return;
  const opened = (await manage(pc, { action: MANAGE.open, profile: placeId, ws: wsId }))?.opened;
  if (!opened) return;
  waits.add(pc.id, opened);
  showAwaited(); // its new state may have come before its answer
}

/** Shows each terminal asked for there once its computer lists it. */
function showAwaited() {
  /** @param {string} id */
  const listed = id => {
    const pc = pcs.find(p => p.id === id);
    return pc?.online ? stateOf(pc).terminals.map(t => t.id) : [];
  };
  for (const w of waits.take(listed)) {
    const pc = pcs.find(p => p.id === w.pc);
    if (pc) openTerminal(pc, w.pane);
  }
}

/**
 * Why a computer won't: it's too old to say, or its Settings › Remote doesn't allow it. Asked anew each time, and its
 * state follows its settings live, so this needs no reconnecting.
 * @param {Pc} pc
 * @param {boolean | undefined} allowed
 */
const refusal = (pc, allowed) => (allowed ? undefined : allowed === undefined
  ? `Update ${pc.name} to do this from here.` : `${pc.name} doesn’t allow this: Settings › Remote there.`);

/**
 * Asks for a new workspace's name, then opens it there.
 * @param {Pc} pc
 */
function newWorkspaceThere(pc) {
  return modal(FORM_DIALOG, `
    <h3>New workspace on ${escapeHtml(pc.name)}</h3>
    <label class="dialog-field">Name<input class="field" data-pc-ws-name spellcheck="false" autocomplete="off"></label>
    <div class="dialog-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Create</button></div>`, (dialog, close) => ({
    submit: () => {
      manage(pc, { action: MANAGE.newWorkspace, name: /** @type {HTMLInputElement} */ (dialog.querySelector('[data-pc-ws-name]')).value });
      close(true);
    },
  }));
}

/**
 * Closes a workspace or a terminal there, first saying what still runs in it.
 * @param {Pc} pc
 * @param {string} name
 * @param {PcState['terminals']} terminals what closes with it
 * @param {Record<string, unknown>} args
 */
async function closeThere(pc, name, terminals, args) {
  const running = terminals.filter(t => t.activity).map(t => t.title);
  const body = `${running.length ? `Still running: ${running.join(', ')}. ` : ''}${pc.name} keeps it in Recently closed, with its output.`;
  if (await confirmDialog({ title: `Close ${name} on ${pc.name}?`, body, confirm: `Close on ${pc.name}` })) manage(pc, args);
}

/**
 * New terminal in a workspace of a computer: greyed, saying why, when it doesn't allow it.
 * @param {Pc} pc
 * @param {string} wsId
 * @returns {MenuEntry}
 */
function newTerminalItem(pc, wsId) {
  const why = refusal(pc, stateOf(pc).opening);
  return { label: 'New terminal', icon: ICONS.plus, disabled: !!why, title: why, submenu: why ? undefined : () => placesNow(pc, wsId) };
}

/**
 * The shells a computer offers for a new terminal, as it is now (it may have gone offline, or been forgotten, since
 * the menu with New terminal opened).
 * @param {Pc} pc
 * @param {string} wsId
 * @returns {MenuEntry[]}
 */
function placesNow(pc, wsId) {
  const now = pcs.find(p => p.id === pc.id);
  if (!now?.online) return [offlineRow(now ?? pc, iconOf(now ?? pc))];
  return (stateOf(now).places ?? []).map(p => ({ label: p.name, action: () => { manage(now, { action: MANAGE.open, profile: p.id, ws: wsId }); } }));
}

/** The menu item that shows one of a computer's workspaces here. */
const SHOW_HERE = 'Show here';

/**
 * Show here: the computer's workspace in front here, its empty page offering what the computer can open (in that
 * workspace there) when none of its terminals is open here yet.
 * @param {Pc} pc
 * @param {string} wsId its workspace there
 * @returns {MenuEntry}
 */
function showHereItem(pc, wsId) {
  return { label: SHOW_HERE, icon: ICONS.monitor, action: () => showSpace(spaceOf(pc, wsId)) };
}

/**
 * New workspace on a computer: greyed, saying why, when it doesn't allow it.
 * @param {Pc} pc
 * @returns {MenuEntry}
 */
function newWorkspaceItem(pc) {
  const why = refusal(pc, stateOf(pc).opening);
  return { label: `New workspace on ${pc.name}`, icon: ICONS.workspaces, disabled: !!why, title: why, action: () => { newWorkspaceThere(pc); } };
}

/** What Close on a computer closes there, as its menu item says it. */
const CLOSING = Object.freeze({ workspace: 'workspace', terminal: 'terminal' });

/**
 * Close on a computer: greyed, saying why, when it doesn't allow it.
 * @param {Pc} pc
 * @param {string} what
 * @param {() => void} action
 * @returns {MenuEntry}
 */
function closeItem(pc, what, action) {
  const why = refusal(pc, stateOf(pc).closing);
  return { label: `Close ${what} on ${pc.name}`, icon: ICONS.trash, danger: true, disabled: !!why, title: why, action };
}

/** @param {Pc} pc @param {MouseEvent} e */
function computerMenu(pc, e) {
  showMenu([
    ...(pc.online ? /** @type {MenuEntry[]} */ ([newWorkspaceItem(pc), SEPARATOR]) : []),
    ...kindMenu(pc.id, stateOf(pc).device),
    { label: 'Forget this computer', icon: ICONS.trash, danger: true, action: async () => {
      if (await confirmDialog({ title: `Forget ${pc.name}?`, body: 'Its terminals open here close. Pair it again with a new code.', confirm: 'Forget' })) send(PAGE.pcRemove, { id: pc.id });
    } },
  ], { x: e.clientX, y: e.clientY });
}

/** Opens, folds or adds from a row of the computers' tree. @param {MouseEvent} e */
function onTreeClick(e) {
  const el = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-pc-computer], [data-pc-workspace], [data-pc-terminal], [data-pc-add]'));
  if (!el) return;
  e.stopPropagation();
  const { pcComputer, pcWorkspace, pcTerminal, pane } = el.dataset;
  const key = pcComputer ?? pcWorkspace;
  if (el.dataset[ROW.add] !== undefined) addComputer();
  else if (key) {
    if (!folded.delete(key)) folded.add(key);
    redraw();
  } else if (pcTerminal && pane) {
    const pc = pcs.find(p => p.id === pcTerminal);
    if (pc) flashFromSidebar(openTerminal(pc, pane));
  }
}

/**
 * A computer's workspace's menu: Show here, New terminal, Close.
 * @param {Pc} pc
 * @param {string} id its workspace there
 * @param {{ x: number, y: number }} at
 */
function workspaceMenuThere(pc, id, at) {
  const s = stateOf(pc);
  const ws = s.workspaces.find(w => w.id === id);
  if (ws) showMenu([showHereItem(pc, id), newTerminalItem(pc, id), SEPARATOR, closeItem(pc, CLOSING.workspace, () => closeThere(pc, ws.name, s.terminals.filter(t => t.ws === id), { action: MANAGE.closeWorkspace, ws: id }))], at);
}

/** A row's menu in the computers' tree. @param {MouseEvent} e */
function onTreeMenu(e) {
  const el = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-pc-computer], [data-pc-workspace], [data-pc-terminal]'));
  if (!el) return;
  const { pcComputer, pcWorkspace, pcTerminal, pane } = el.dataset;
  const pc = pcs.find(p => p.id === (pcComputer ?? pcTerminal ?? pcWorkspace?.split('/')[0]));
  if (!pc) return;
  e.preventDefault();
  e.stopPropagation();
  const at = { x: e.clientX, y: e.clientY };
  const s = stateOf(pc);
  if (pcComputer) computerMenu(pc, e);
  else if (pcWorkspace) workspaceMenuThere(pc, pcWorkspace.slice(pc.id.length + 1), at);
  else {
    const t = s.terminals.find(x => x.id === pane);
    if (t) showMenu([closeItem(pc, CLOSING.terminal, () => closeThere(pc, t.title, [t], { action: MANAGE.close, pane: t.id }))], at);
  }
}

// The tree is in the sidebar's list once a computer is paired (before, Add a computer is in Discovered's menu).
const list = byId(WORKSPACE_LIST_ID);
list.addEventListener('click', onTreeClick, true);
list.addEventListener('contextmenu', onTreeMenu, true);

send(PAGE.pcList);
