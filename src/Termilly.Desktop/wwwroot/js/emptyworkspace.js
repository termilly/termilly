// @ts-check
// The page a workspace with no terminals shows (design A, research/mockups/empty-workspace): its name, folder and
// branch, then chips for everything the + menu opens, in rows: Terminals, Agents, Hosts. The default shell comes first.
// A paired computer's workspace offers that computer's shells, agents and hosts, and they open there. Links at the foot
// open Git and the workspace's own menu; a switch there turns the workspace's worktrees on and off. The page goes once a terminal opens (js/panes.js draws the panes).

import { state, on, emit, wsById, defaultProfile, EVENTS } from './store.js';
import { launcherRows, KIND } from './newkinds.js';
import { newTab, setEmptyPage } from './panes.js';
import { makeOther, MAKE } from './newmenu.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { repoOf, DETACHED_LABEL } from './gitstatus.js';
import { computerOffer, openThere } from './remotepc.js';
import { openWorkspaceMenu } from './sidebar.js';
import { TEAM_ICON } from './teamviews.js';
import { USER_FOLDER } from './newworkspacerules.js';
import { byId, targetOf, WORKSPACE_ID } from './dom.js';
import { toolsFill } from './workspacetoolrules.js';
import { worktreesOn, worktreeSwitchOffered, startBranchOffered, startBranchName, setWorktreesOn, openStartBranchList, FROM_LABEL } from './workspaceworktrees.js';

/** @typedef {import('./newkinds.js').Openable} Openable */

/** The page's root, in a workspace's layer. */
const PAGE_CLASS = 'ew-page';
/** The chip that takes the keys when the workspace comes in front: the default shell's, else the first. */
const FIRST = 'data-ew-first';
/** The foot's links. */
const LINK = Object.freeze({ git: 'git', settings: 'settings', worktrees: 'worktrees', startBranch: 'start-branch' });
/** The foot's switch: each new agent here gets a worktree of its own (the workspace's "Agents work in"). */
const WORKTREES_LABEL = 'Agents in worktrees';
/** What each layer shows now, so a redraw with nothing changed keeps it (and the keys on a chip). */
/** @type {WeakMap<HTMLElement, string>} */
const drawn = new WeakMap();
const container = byId(WORKSPACE_ID);

/**
 * A chip that opens a profile (or a computer's place): its badge and name.
 * @param {Openable} p
 * @param {string} attr data-ew-profile here, data-ew-place on another computer
 * @param {boolean} first
 */
const profileChip = (p, attr, first) => `<button class="ew-chip${first ? ' ew-default' : ''}" ${attr}="${escapeHtml(p.id)}"${first ? ` ${FIRST}` : ''}>
  ${badgeHtml({ icon: p.icon ?? '' })}<span class="ew-name">${escapeHtml(p.name)}</span></button>`;

/** A chip that does what one of the + menu's entries does. @param {string} make @param {string} icon @param {string} name */
const makeChip = (make, icon, name) => `<button class="ew-chip" data-ew-make="${make}"><span class="ew-glyph">${icon}</span><span class="ew-name">${escapeHtml(name)}</span></button>`;

/** A row of chips under its heading; none when it has no chips. @param {string} heading @param {string[]} chips */
const rowHtml = (heading, chips) => (chips.length ? `<p class="ew-cap">${heading}</p><div class="ew-chips">${chips.join('')}</div>` : '');

/** Each row's heading, in the page's order. */
const ROW_HEADINGS = Object.freeze([[KIND.terminals, 'Terminals'], [KIND.agents, 'Agents'], [KIND.hosts, 'Hosts']]);

/** The rows, each under its heading. @param {Record<string, string[]>} chips the chips by kind */
const rowsHtml = chips => ROW_HEADINGS.map(([kind, heading]) => rowHtml(heading, chips[kind])).join('');

/** This PC's chips, by row: the default shell first. */
function localRows() {
  const def = defaultProfile();
  const rows = launcherRows(state.profiles, def);
  const chip = (/** @type {SessionProfile} */ p) => profileChip(p, 'data-ew-profile', p.id === def);
  const agents = [...rows.agents.map(chip), makeChip(MAKE.teamRun, TEAM_ICON, 'Start a team run')];
  return rowsHtml({ terminals: rows.terminals.map(chip), agents, hosts: rows.hosts.map(chip) });
}

/**
 * A paired computer's chips: its own shells, agents and hosts, or why there are none.
 * @param {string} pcId
 * @param {string} [wsId] its workspace there
 */
function computerRows(pcId, wsId) {
  const offer = computerOffer(pcId, wsId);
  if (offer.why) return `<p class="ew-why">${escapeHtml(offer.why)}</p>`;
  const rows = launcherRows(offer.places, null);
  const chip = (/** @type {Openable} */ p) => profileChip(p, 'data-ew-place', false);
  return rowsHtml({ terminals: rows.terminals.map(chip), agents: rows.agents.map(chip), hosts: rows.hosts.map(chip) });
}

/** The parts of the line under the name that are known, one after another. @param {(string | null | undefined)[]} parts */
const subLine = parts => parts.filter(Boolean).map(s => escapeHtml(/** @type {string} */ (s))).join(' · ');

/**
 * The line under the name: the folder its terminals open in (the user's own when it has none) and the branch it's on, or
 * its folder on the computer.
 * @param {Workspace} ws
 */
export function subHtml(ws) {
  if (ws.remote) {
    const offer = computerOffer(ws.remote, ws.remoteWs);
    return subLine([offer.folder ?? (offer.why ? null : USER_FOLDER), `On ${offer.name}`]);
  }
  const repo = repoOf(ws.cwd);
  return subLine([ws.cwd ?? USER_FOLDER, repo ? (repo.detached ? DETACHED_LABEL : repo.branch) : null]);
}

/**
 * The foot's worktrees switch, and with it on the branch they start from (research/mockups/worktree-empty-workspace D).
 * None where the workspace's menu doesn't offer the choice.
 * @param {Workspace} ws
 */
function worktreesHtml(ws) {
  if (!worktreeSwitchOffered(ws)) return '';
  const on = worktreesOn(ws);
  const from = startBranchOffered(ws)
    ? `<button class="ew-from" data-ew-link="${LINK.startBranch}" title="${FROM_LABEL}">${ICONS.git}<span>${escapeHtml(startBranchName(ws))}</span>${ICONS.chevronDown}</button>`
    : '';
  return `<button class="ew-link ew-switch" role="switch" aria-checked="${on}" data-ew-link="${LINK.worktrees}"><span class="switch"><span></span></span><span>${WORKTREES_LABEL}</span></button>${from}`;
}

/** The foot's links: what this PC can do for the workspace (a computer's workspace has none here). @param {Workspace} ws */
function footHtml(ws) {
  if (ws.remote) return '';
  /** @param {string} link @param {string} icon @param {string} name */
  const a = (link, icon, name) => `<button class="ew-link" data-ew-link="${link}">${icon}<span>${name}</span></button>`;
  return `<div class="ew-foot">${repoOf(ws.cwd) ? a(LINK.git, ICONS.gitLogo, 'Git') : ''}${worktreesHtml(ws)}<span class="ew-gap"></span>${a(LINK.settings, ICONS.settings, 'Workspace settings')}</div>`;
}

/** The whole page. @param {Workspace} ws */
export function pageHtml(ws) {
  const sub = subHtml(ws);
  return `<div class="${PAGE_CLASS}"><div class="ew-body">
    <h3 class="ew-title">${escapeHtml(ws.name)}</h3>${sub ? `<div class="ew-sub">${sub}</div>` : ''}
    ${ws.remote ? computerRows(ws.remote, ws.remoteWs) : localRows()}
    ${footHtml(ws)}
  </div></div>`;
}

/**
 * Draws the page in a workspace's layer, unless it shows that already (so a chip with the keys keeps them). The
 * first chip takes them when none is marked.
 * @param {HTMLElement} layer
 * @param {Workspace} ws
 */
function draw(layer, ws) {
  const html = pageHtml(ws);
  if (drawn.get(layer) === html && layer.firstElementChild?.classList.contains(PAGE_CLASS)) return;
  const link = /** @type {HTMLElement | null} */ (layer.querySelector('[data-ew-link]:focus'))?.dataset.ewLink;
  layer.innerHTML = html;
  drawn.set(layer, html);
  // A switch flipped from the keys keeps them: the redraw it causes replaces the button.
  if (link) /** @type {HTMLElement | null} */ (layer.querySelector(`[data-ew-link="${link}"]`))?.focus();
  if (!layer.querySelector(`[${FIRST}]`)) layer.querySelector('.ew-chip')?.setAttribute(FIRST, '');
}

/** Draws the page again wherever it shows: what can be opened, the workspace's name or folder, or a branch changed. */
function redraw() {
  for (const ws of [...state.workspaces, ...state.remoteSpaces]) {
    const layer = /** @type {HTMLElement | null} */ (container.querySelector(`:scope > .ws-layer[data-ws="${CSS.escape(ws.id)}"]`));
    if (!ws.root && !toolsFill(ws) && layer) draw(layer, ws);
  }
}

/**
 * Opens what a foot link names.
 * @param {string} link
 * @param {Workspace} ws
 * @param {HTMLElement} el
 */
function follow(link, ws, el) {
  if (link === LINK.git) emit(EVENTS.openGit, { folder: ws.cwd });
  else if (link === LINK.settings) openWorkspaceMenu(ws, el);
  else if (link === LINK.worktrees) setWorktreesOn(ws, !worktreesOn(ws));
  else if (link === LINK.startBranch) openStartBranchList(ws, el);
}

/**
 * Does what a chip or link on the page says, in the workspace whose page it is.
 * @param {MouseEvent} e
 */
function onClick(e) {
  const el = /** @type {HTMLElement | null} */ (targetOf(e).closest(`.${PAGE_CLASS} button`));
  const ws = wsById(/** @type {HTMLElement | null} */ (el?.closest('.ws-layer'))?.dataset.ws ?? '');
  if (!el || !ws) return;
  const { ewProfile, ewPlace, ewMake, ewLink } = el.dataset;
  if (ewProfile) newTab({ profile: ewProfile, wsId: ws.id });
  else if (ewPlace && ws.remote && ws.remoteWs) openThere(ws.remote, ewPlace, ws.remoteWs);
  else if (ewMake) makeOther(ewMake, ws.id);
  else if (ewLink) follow(ewLink, ws, el);
}

container.addEventListener('click', onClick);
for (const event of [EVENTS.profiles, EVENTS.workspaces, EVENTS.settings, EVENTS.computers]) on(event, redraw);
setEmptyPage(draw, `.${PAGE_CLASS} [${FIRST}]`);
