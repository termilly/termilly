// @ts-check
// The + menu: what can be made in a workspace. A find box with the keyboard in it, then one list: the agents, this
// computer's shells, adding a Termilly computer, and entries whose submenus hold the team run's ways in, the SSH hosts
// (and adding one), and the containers and serial ports, so the menu stays short however many there are. Typing finds
// any of them, hosts included, in the one list.
// The title bar's + makes things in the workspace in front; the + on a workspace's row in the sidebar, and New terminal
// here in its right-click menu (this menu opens beside that one), in that one.
// An agent's or shell's row has two worktree buttons, where the workspace is a repository here (js/newworktree.js): one
// opens it in a new worktree from the workspace's branch (Alt+Enter), the other first lists the branches to start from
// (Alt+Shift+Enter, or Right).
// Every row has a pin, which moves it right under the find box (js/newmenupins.js).

import { state, emit, on, wsById, defaultProfile, installedAgents, EVENTS } from './store.js';
import { newMenuGroups } from './newkinds.js';
import { PAGE } from './protocol.js';
import { send } from './host.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { byId, targetOf } from './dom.js';
import { fuzzyMatch, markMatch } from './fuzzy.js';
import { walkList, markRow } from './listcursor.js';
import { newTab } from './panes.js';
import { NEW_MENU_ICONS, worktreeIcon } from './newmenuicons.js';
import { openNewTeam } from './teammembersopen.js';
import { openPopover, closePopover, closeAll, placeAgain, showMenu, isOpen, SEPARATOR, SIDE } from './popups.js';
import { teamRunMenuItems } from './teamrunmenu.js';
import { addComputer } from './addcomputer.js';
import { addConnection } from './ssh.js';
import { togglePin, pinHtml, rowId, withPinned } from './newmenupins.js';
import { offersWorktree, openInWorktree, pickBranchFor, worktreeTitles } from './newworktree.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./newmenupins.js').Row} Row */
/** @typedef {import('./newmenupins.js').Group} Group */

const ROW = '.new-row';
/** A row's id, before its place in the list: the find box names the picked one for screen readers. */
const ROW_ID = 'new-row-';
/** With Alt, pins the picked row: by its place on the keyboard, as Option+P types a letter on macOS. */
const PIN_KEY = 'KeyP';
/** A digit key, as Ctrl+Shift+digit opens that profile. */
const DIGIT = /^Digit([1-9])$/;
const SELECTED = 'sel';
/** A row's worktree buttons, by their data-worktree: from the workspace's branch, or from one picked in a list. */
const WORKTREE = Object.freeze({ here: 'here', pick: 'pick' });
/** What an entry that isn't a profile does, by its data-new; ssh and devices only open their submenus. */
export const MAKE = Object.freeze({ teamRun: 'teamRun', team: 'team', refresh: 'refresh', computer: 'computer', sshHost: 'sshHost', ssh: 'ssh', devices: 'devices' });
const LABEL = Object.freeze({
  agents: 'Agents', terminals: 'Terminals', computers: 'Termilly computers', ssh: 'SSH hosts', devices: 'Containers and serial',
  team: 'New team', computer: 'Add new Termilly computer', sshHost: 'Add new SSH host', refresh: 'Refresh containers and pods',
});

const menu = byId('profile-menu');
const input = /** @type {HTMLInputElement} */ (byId('new-find'));
const items = byId('profile-items');
const newButton = byId('new-button');

/** The rows shown, in order, and the one picked. @type {{ rows: Row[], cursor: number }} */
const list = { rows: [], cursor: 0 };
/** The workspace things are made in: the one whose + opened the menu; none means the one in front. @type {string | null} */
let target = null;
/** Whether it's open beside another menu, which Left goes back to. */
let beside = false;
/** The submenu open, its row, and whether the pointer opened it (the find box kept the keys). @type {{ el: HTMLElement, i: number, byPointer: boolean } | null} */
let flyout = null;
/** What the list was last drawn from (drawnFrom). */
let drawn = '';

/** All the list depends on besides what's typed. */
const drawnFrom = () => JSON.stringify([state.profiles, defaultProfile(), findsContainers(), target, state.activeId, target ? wsById(target)?.name : '', worktreeTitles(targetId()).here]);

/** Whether containers and pods are looked for, so looking again makes sense. */
const findsContainers = () => state.settings.shells.dynamicSources !== false;

/** @param {SessionProfile} profile @returns {Row} */
const profileRow = profile => ({ name: profile.name, profile });
/** A host says where it is, as its name alone may not. @param {SessionProfile} profile @returns {Row} */
const hostRow = profile => ({ name: profile.name, profile, detail: profile.description });

/** Hosts as a submenu's entries. @param {SessionProfile[]} profiles @returns {MenuEntry[]} */
const hostEntries = profiles => profiles.map(p => ({
  label: p.name, icon: badgeHtml(p), title: p.description,
  hint: `<span class="new-detail">${escapeHtml(p.description ?? '')}</span>`,
  action: () => newTab({ profile: p.id, wsId: targetId() }),
}));

/** @returns {MenuEntry[]} */
const teamEntries = () => [...teamRunMenuItems(targetId()), SEPARATOR, { label: LABEL.team, icon: ICONS.plus, action: () => makeOther(MAKE.team) }];

/** Adding a host, then the hosts there are. @param {SessionProfile[]} ssh @returns {MenuEntry[]} */
function sshEntries(ssh) {
  const add = { label: LABEL.sshHost, icon: ICONS.plus, action: () => makeOther(MAKE.sshHost) };
  return ssh.length ? [add, SEPARATOR, ...hostEntries(ssh)] : [add];
}

/** @param {SessionProfile[]} devices @returns {MenuEntry[]} */
function deviceEntries(devices) {
  const entries = hostEntries(devices);
  if (!findsContainers()) return entries;
  if (devices.length) entries.push(SEPARATOR);
  entries.push({ label: LABEL.refresh, title: 'docker ps · kubectl get pods', action: () => makeOther(MAKE.refresh) });
  return entries;
}

/** Pairing another Termilly. @type {Row} */
const computerRow = { name: LABEL.computer, make: MAKE.computer, icon: NEW_MENU_ICONS.add };

/** The menu as it opens: hosts in submenus; the containers' left out with nothing in it. @returns {Group[]} */
function wholeMenu() {
  const { agents, terminals, ssh, devices } = newMenuGroups(state.profiles);
  /** @type {Row[]} */
  const others = [
    computerRow,
    { name: LABEL.ssh, make: MAKE.ssh, icon: NEW_MENU_ICONS.hosts, submenu: () => sshEntries(ssh) },
  ];
  if (devices.length || findsContainers()) others.push({ name: LABEL.devices, make: MAKE.devices, icon: NEW_MENU_ICONS.devices, submenu: () => deviceEntries(devices) });
  return [
    { label: LABEL.agents, rows: [...agents.map(profileRow), ...agentRows()] },
    { label: LABEL.terminals, rows: terminals.map(profileRow) },
    { label: '', rows: others },
  ];
}

/** What's made with agents besides starting one: nothing while no agent is installed, as there is none to run. @returns {Row[]} */
const agentRows = () => (!installedAgents().length ? [] : [
  { name: 'Team run', make: MAKE.teamRun, icon: NEW_MENU_ICONS.team, submenu: teamEntries },
]);

/** The Team run submenu's New team, to find by typing: there only when Team run is. @returns {Row[]} */
const newTeamRows = () => (installedAgents().length ? [{ name: LABEL.team, make: MAKE.team, icon: NEW_MENU_ICONS.add }] : []);

/** Everything there is, hosts too, in one list to find in. @returns {Group[]} */
function everything() {
  const { agents, terminals, ssh, devices } = newMenuGroups(state.profiles);
  return [
    { label: LABEL.agents, rows: [...agents.map(profileRow), ...agentRows(), ...newTeamRows()] },
    { label: LABEL.terminals, rows: terminals.map(profileRow) },
    { label: LABEL.computers, rows: [computerRow] },
    { label: LABEL.ssh, rows: [{ name: LABEL.sshHost, make: MAKE.sshHost, icon: NEW_MENU_ICONS.add }, ...ssh.map(hostRow)] },
    { label: LABEL.devices, rows: devices.map(hostRow) },
  ];
}

/** How well a row matches, or null when it doesn't. @param {Row} row @param {string} q */
const scoreOf = (row, q) => fuzzyMatch(q, `${row.name} ${row.profile?.description ?? ''}`)?.score ?? null;

/** @param {Row} row @param {number} i @param {string} q */
function rowHtml(row, i, q) {
  const { name, profile, detail, make, icon, submenu } = row;
  const what = profile ? `data-profile="${escapeHtml(profile.id)}" title="${escapeHtml(profile.description ?? '')}"` : `data-new="${make}"`;
  return `<div class="menu-row new-row${i === list.cursor ? ` ${SELECTED}` : ''}" role="option" id="${ROW_ID}${i}" data-i="${i}" ${what}${submenu ? ' aria-haspopup="menu"' : ''}>
    ${profile ? badgeHtml(profile) : `<span class="new-glyph">${icon}</span>`}
    <span class="menu-label">${markMatch(name, q, escapeHtml)}${detail ? `<span class="new-detail">${escapeHtml(detail)}</span>` : ''}</span>
    ${pinHtml(row)}
    ${profile && profile.id === defaultProfile() ? '<span class="new-note new-default">Default</span>' : ''}
    ${submenu ? '<span class="new-arrow">›</span>' : ''}
    ${profile && offersWorktree(profile, targetId()) ? worktreeButtons() : ''}</div>`;
}

/** A row's two worktree buttons, each saying which branch it starts from, side by side with a line between. */
function worktreeButtons() {
  const titles = worktreeTitles(targetId());
  const buttons = Object.values(WORKTREE).map(kind => `<button class="new-worktree" data-worktree="${kind}" tabindex="-1" title="${escapeHtml(titles[kind])}" aria-label="${escapeHtml(titles[kind])}">${worktreeIcon(kind)}</button>`);
  return `<span class="new-worktrees">${buttons.join('<span class="new-worktree-line"></span>')}</span>`;
}

/** The groups' rows under their headings; the first heading says which workspace, when it isn't the one in front. @param {Group[]} groups @param {string} q */
function groupsHtml(groups, q) {
  const ws = target && target !== state.activeId ? wsById(target) : null;
  const where = ws ? `<span class="new-where">in ${escapeHtml(ws.name)}</span>` : '';
  let i = 0;
  return groups.map(({ label, rows }, g) => (label ? `<div class="menu-group"><span>${label}</span>${g ? '' : where}</div>` : '<div class="menu-separator"></div>')
    + rows.map(row => rowHtml(row, i++, q)).join('')).join('');
}

/** The row that matches best: what Enter opens. @param {Row[]} rows @param {string} q */
function bestOf(rows, q) {
  const scores = rows.map(row => scoreOf(row, q) ?? -Infinity);
  return Math.max(0, scores.indexOf(Math.max(...scores)));
}

/** Tells screen readers the picked row: the find box has the focus. */
const sayPicked = () => input.setAttribute('aria-activedescendant', list.rows.length ? `${ROW_ID}${list.cursor}` : '');

/** Draws the list for what's typed. @param {boolean} [keep] the picked row stays picked, when it's still there */
function draw(keep = false) {
  // Its row is drawn again below: the submenu would be left hanging from one that is gone.
  closeFlyout();
  drawn = drawnFrom();
  const q = input.value.trim();
  const before = keep ? list.rows[list.cursor] : undefined;
  const picked = before && rowId(before);
  const groups = (q ? everything().map(g => ({ ...g, rows: g.rows.filter(row => scoreOf(row, q) !== null) })) : withPinned(wholeMenu(), everything().flatMap(g => g.rows))).filter(g => g.rows.length);
  list.rows = groups.flatMap(g => g.rows);
  const kept = picked ? list.rows.findIndex(row => rowId(row) === picked) : -1;
  list.cursor = kept >= 0 ? kept : q ? bestOf(list.rows, q) : 0;
  items.innerHTML = groupsHtml(groups, q) || '<div class="menu-empty">Nothing found</div>';
  sayPicked();
  if (isOpen(menu)) placeAgain(menu);
}

/**
 * Draws the menu again as profiles or settings change, with what's typed and the picked row kept. A change to nothing it
 * shows leaves an open submenu, and the keys in it, alone.
 */
export function renderNewMenu() {
  if (!flyoutOpen() || drawn !== drawnFrom()) draw(true);
}

/**
 * Opens the menu at a button (closes it when it's open there), for a workspace.
 * @param {HTMLElement} anchor
 * @param {string | null} [workspace] the workspace things are made in; none means the one in front
 * @param {import('./popups.js').BesideOptions} [options] when it opens beside a menu's row
 */
export function openNewMenu(anchor, workspace = null, options) {
  const wasHere = anchor.classList.contains('open');
  if (closePopover(menu) && wasHere) return;
  target = workspace;
  beside = !!options;
  // Last on the page, so it's over the menu it opens beside where a narrow window makes them overlap.
  if (beside) menu.ownerDocument.body.append(menu);
  input.value = '';
  draw();
  openPopover(menu, anchor, options);
  items.scrollTop = 0;
  input.focus();
}

/** The workspace to make something in: the menu's, while it's still there. */
const targetId = () => (target && wsById(target) ? target : state.activeId) ?? undefined;

/**
 * Does what an entry that isn't a profile says (the empty workspace page's chips too).
 * @param {string} make
 * @param {string | undefined} [wsId] the workspace to make it in: the menu's by default
 */
export function makeOther(make, wsId = targetId()) {
  if (make === MAKE.refresh) return send(PAGE.profilesRefresh);
  if (make === MAKE.teamRun) return emit(EVENTS.startRun, wsId);
  if (make === MAKE.team) return void openNewTeam();
  if (make === MAKE.computer) return addComputer();
  if (make === MAKE.sshHost) return addConnection();
}

/**
 * Opens what the row at `i` says, or its submenu with the keys in it.
 * @param {number} i
 * @param {boolean} [inWorktree] a profile's terminal in a new worktree, where that's offered
 */
function openAt(i, inWorktree = false) {
  const row = list.rows[i];
  if (!row) return;
  if (row.submenu) return openFlyout(i);
  closeAll();
  if (row.profile && inWorktree && offersWorktree(row.profile, targetId())) void openInWorktree(row.profile, targetId());
  else if (row.profile) newTab({ profile: row.profile.id, wsId: targetId() });
  else if (row.make) makeOther(row.make);
}

/**
 * The branch list beside the row at `i`: the branch picked opens its terminal in a new worktree from there. The + menu
 * stays open under it, and has the keys back when it closes.
 * @param {number} i
 */
function openBranchesAt(i) {
  const row = list.rows[i];
  const anchor = /** @type {HTMLElement | null} */ (items.querySelector(`[data-i="${i}"]`));
  if (!row?.profile || !anchor || !offersWorktree(row.profile, targetId())) return;
  closeFlyout();
  pick(i);
  const el = pickBranchFor(row.profile, targetId(), anchor, () => { if (!menu.hidden) input.focus(); });
  if (el) flyout = { el, i, byPointer: false };
}

/** @param {number} i */
function pick(i) {
  if (flyout && flyout.i !== i) closeFlyout();
  list.cursor = i;
  sayPicked();
  markRow(/** @type {NodeListOf<HTMLElement>} */ (items.querySelectorAll(ROW)), i, SELECTED);
}

/** Scrolls the picked row into sight, in a list drawn anew. */
const showPicked = () => items.querySelector(`.${SELECTED}`)?.scrollIntoView({ block: 'nearest' });

/** Pins the row at `i` or unpins it; it stays the one picked, wherever it goes. @param {number} i */
function pinAt(i) {
  if (!list.rows[i]) return;
  list.cursor = i;
  togglePin(list.rows[i]);
  draw(true);
  showPicked();
}

/** The rows of the submenu that take the keys, in order. @param {HTMLElement} el */
const flyoutRows = el => [.../** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(':scope > .menu-row'))];

/**
 * A row's submenu, beside it; the + menu stays open under it, and picking from it closes both.
 * @param {number} i
 * @param {boolean} [byPointer] pointed at: the find box keeps the keys
 */
function openFlyout(i, byPointer = false) {
  const anchor = /** @type {HTMLElement | null} */ (items.querySelector(`[data-i="${i}"]`));
  const entries = list.rows[i]?.submenu?.();
  if (!anchor || !entries) return;
  closeFlyout();
  // Closed by Left or Escape, the keys go back to the find box with the + menu still open.
  const el = showMenu(entries, anchor, { side: SIDE.right, nested: true, keepFocus: byPointer, className: list.rows[i].make === MAKE.teamRun ? '' : 'new-hosts', onClose: () => { if (!menu.hidden) input.focus(); } });
  flyout = { el, i, byPointer };
}

/** Whether a submenu is open, or the one of the row at `i`. @param {number} [i] */
const flyoutOpen = i => !!flyout && isOpen(flyout.el) && (i === undefined || flyout.i === i);

function closeFlyout() {
  const open = flyout;
  flyout = null;
  if (open && isOpen(open.el)) closePopover(open.el);
}

// The saved goals can arrive while the submenu is open (the first time): it shows them in its place.
on(EVENTS.savedGoals, () => {
  if (!flyout || !flyoutOpen() || list.rows[flyout.i]?.make !== MAKE.teamRun) return;
  // The row the keys were on stays the one they are on: opening it again would put them on the first.
  const at = flyoutRows(flyout.el).indexOf(/** @type {HTMLElement} */ (menu.ownerDocument.activeElement));
  openFlyout(flyout.i, flyout.byPointer && at < 0);
  if (at >= 0 && flyout) flyoutRows(flyout.el)[at]?.focus();
});

newButton.addEventListener('click', () => openNewMenu(newButton));

input.addEventListener('input', () => {
  draw();
  showPicked();
});
walkList({ input, list: items, row: ROW, cursor: () => list.cursor, count: () => list.rows.length, pick,
  enter: (i, e) => (e.altKey && e.shiftKey ? openBranchesAt(i) : openAt(i, e.altKey)) });
input.addEventListener('keydown', e => {
  // Ctrl+Shift+digit opens a profile here too (js/main.js leaves the keys typed in a field alone).
  const digit = e.ctrlKey && e.shiftKey && !e.altKey ? DIGIT.exec(e.code)?.[1] : null;
  const profile = digit ? state.profiles[Number(digit) - 1] : null;
  if (profile) {
    e.preventDefault();
    closeAll();
    newTab({ profile: profile.id, wsId: targetId() });
    return;
  }
  if (e.code === PIN_KEY && e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey) {
    e.preventDefault();
    if (!e.repeat) pinAt(list.cursor); // held down, it would pin and unpin in turns
    return;
  }
  if (e.key === 'ArrowLeft' && beside && !input.value) {
    e.preventDefault();
    closePopover(menu);
    return;
  }
  // Right at the end of what's typed opens the picked row's submenu, or its branch list; inside it, it moves the caret.
  if (e.key !== 'ArrowRight' || input.selectionStart !== input.value.length) return;
  const row = list.rows[list.cursor];
  if (row?.submenu) openFlyout(list.cursor);
  else if (row?.profile && offersWorktree(row.profile, targetId())) openBranchesAt(list.cursor);
  else return;
  e.preventDefault();
});

/** The row an event is on, by its place in the list; null when it's on none. @param {Event} e */
function rowAt(e) {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
  return row ? Number(row.dataset.i) : null;
}

// Pointing at a row with a submenu opens it, as in the app's other menus.
items.addEventListener('mousemove', e => {
  const i = rowAt(e);
  if (i !== null && list.rows[i]?.submenu && !flyoutOpen(i)) openFlyout(i, true);
});
// A submenu follows its row as the list scrolls, and closes once the row is out of sight.
items.addEventListener('scroll', () => {
  if (!flyout || !flyoutOpen()) return;
  const row = items.querySelector(`[data-i="${flyout.i}"]`)?.getBoundingClientRect();
  const { top, bottom } = items.getBoundingClientRect();
  if (row && row.bottom > top && row.top < bottom) placeAgain(flyout.el);
  else closeFlyout();
});
// The find box keeps the keyboard.
items.addEventListener('mousedown', e => e.preventDefault());
items.addEventListener('click', e => {
  const i = rowAt(e);
  if (i === null) return;
  if (/** @type {HTMLElement | null} */ (targetOf(e).closest('[data-new-pin]'))?.dataset.newPin !== undefined) return pinAt(i);
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-worktree]'))?.dataset.worktree;
  if (button === WORKTREE.pick) openBranchesAt(i);
  // The submenu pointing opened stays, and gets the keys.
  else if (flyout && flyoutOpen(i) && list.rows[i]?.submenu) flyoutRows(flyout.el)[0]?.focus();
  else openAt(i, button === WORKTREE.here);
});
