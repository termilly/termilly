// @ts-check
// The + menu: what can be made in a workspace. One row of icons picks a kind (terminals, agents and teams, hosts and
// serial ports), and only that kind's entries are listed, so the menu stays short however many shells and hosts there
// are. The title bar's + makes things in the workspace in front; the + on a workspace's row in the sidebar, in that one.

import { state, emit, on, wsById, EVENTS } from './store.js';
import { KIND, KIND_SOURCES, groupBySource, shortcutDigit } from './newkinds.js';
import { PAGE } from './protocol.js';
import { send } from './host.js';
import { escapeHtml, badgeHtml, keysHtml, ICONS } from './ui.js';
import { byId, find, targetOf } from './dom.js';
import { newTab, switchWorkspace } from './panes.js';
import { openNewWorktree } from './worktree.js';
import { TEAM_ICON, iconHtml } from './teamviews.js';
import { editTeam } from './teamform.js';
import { SECTION } from './settings/page.js';
import { openPopover, closePopover, showMenu, isOpen, SIDE } from './popups.js';
import { teamRunMenuItems } from './teamrunmenu.js';

/** The rows of the menu. */
const MENU_ITEM = '.menu-item';
/** The icon of the kind shown, in the icon row. */
const SHOWN_KIND = '.new-kind.on';
/** What an entry that isn't a profile does, by its data-new. */
export const MAKE = Object.freeze({ worktree: 'worktree', teamRun: 'teamRun', team: 'team', refresh: 'refresh' });

/**
 * Each kind: its icon and name, and the profile sources it lists (none for agents and teams, whose entries are fixed).
 * @type {readonly { id: string, label: string, icon: string, sources: string[] }[]}
 */
const KINDS = Object.freeze([
  { id: KIND.terminals, label: 'Terminals', icon: ICONS.terminal, sources: KIND_SOURCES[KIND.terminals] },
  { id: KIND.agents, label: 'Agents and teams', icon: TEAM_ICON, sources: KIND_SOURCES[KIND.agents] },
  { id: KIND.hosts, label: 'Hosts and serial', icon: ICONS.remote, sources: KIND_SOURCES[KIND.hosts] },
]);

const menu = byId('profile-menu');
const kinds = find(menu, '.new-kinds');
const title = find(menu, '.new-title');
const items = byId('profile-items');
const newButton = byId('new-button');

/** The kind listed now; the menu opens on the one it was left on. */
let shown = /** @type {string} */ (KIND.terminals);
/** The workspace things are made in: the one whose + opened the menu; none means the one in front. @type {string | null} */
let target = null;

/** At the end of an entry that opens a submenu. */
const SUB_ARROW = '<span class="sub-arrow">›</span>';

/** An entry that isn't a profile. @param {string} make @param {string} icon @param {string} name @param {string} description */
const entry = (make, icon, name, description, arrow = '') => `<button class="menu-item" role="menuitem" data-new="${make}">${iconHtml(icon)}<span class="label"><span class="name">${name}</span><span class="description">${description}</span></span>${arrow}</button>`;

/** A kind's profiles, under a heading per source when it has several. @param {string[]} sources */
function profilesHtml(sources) {
  const groups = groupBySource(state.profiles, sources);
  return groups.map(({ label, profiles }) => `
    ${groups.length > 1 ? `<div class="menu-group">${escapeHtml(label)}</div>` : ''}
    ${profiles.map(p => {
      const digit = shortcutDigit(state.profiles, p);
      return `<button class="menu-item" role="menuitem" data-profile="${escapeHtml(p.id)}">
        ${badgeHtml(p, '')}
        <span class="label"><span class="name">${escapeHtml(p.name)}</span><span class="description">${escapeHtml(p.description)}</span></span>
        ${digit ? `<span class="keys">${keysHtml(`Ctrl Shift ${digit}`)}</span>` : ''}
      </button>`;
    }).join('')}`).join('');
}

/** What the kind shown lists. */
function entriesHtml() {
  if (shown === KIND.agents) {
    return entry(MAKE.worktree, ICONS.git, 'New agent in worktree', 'A new branch in its own folder, with an agent there')
      + entry(MAKE.teamRun, TEAM_ICON, 'Start a team run', 'A team works on a goal in this workspace', SUB_ARROW)
      + entry(MAKE.team, ICONS.plus, 'New team', 'Agents that plan, build and review together');
  }
  const kind = KINDS.find(k => k.id === shown) ?? KINDS[0];
  const refresh = shown === KIND.hosts && state.settings.shells.dynamicSources !== false
    ? `<button class="menu-item refresh-sources" data-new="${MAKE.refresh}"><span class="label"><span class="name">Refresh containers and pods</span><span class="description">docker ps · kubectl get pods</span></span></button>` : '';
  return (profilesHtml(kind.sources) || '<div class="menu-empty">No hosts or serial ports yet. Add SSH hosts in Settings.</div>') + refresh;
}

/** The keys on the first entry, or on the kind shown when it lists none. */
const focusFirst = () => /** @type {HTMLElement | null} */ (items.querySelector(MENU_ITEM) ?? kinds.querySelector(SHOWN_KIND))?.focus();

/**
 * Draws the menu: the icon row, which workspace it makes things in, and the kind's entries (also as profiles change,
 * when the keys stay in the menu if they were there).
 */
export function renderNewMenu() {
  const hadKeys = !menu.hidden && menu.contains(menu.ownerDocument.activeElement);
  draw();
  if (hadKeys) focusFirst();
}

function draw() {
  // Its entry is drawn again below: the submenu would be left hanging from a button that is gone.
  closeFlyout();
  kinds.innerHTML = KINDS.map(k => `<button class="new-kind${k.id === shown ? ' on' : ''}" role="tab" aria-selected="${k.id === shown}" data-new-kind="${k.id}" title="${k.label}" aria-label="${k.label}">${k.icon}</button>`).join('');
  const ws = target && target !== state.activeId ? wsById(target) : null;
  title.innerHTML = `<span>${escapeHtml((KINDS.find(k => k.id === shown) ?? KINDS[0]).label)}</span>${ws ? `<span class="new-where">in ${escapeHtml(ws.name)}</span>` : ''}`;
  items.innerHTML = entriesHtml();
}

/**
 * Opens the menu at a button (closes it when it's open there), for a workspace.
 * @param {HTMLElement} anchor
 * @param {string | null} [workspace] the workspace things are made in; none means the one in front
 */
export function openNewMenu(anchor, workspace = null) {
  const wasHere = anchor.classList.contains('open');
  if (closePopover(menu) && wasHere) return;
  target = workspace;
  draw();
  openPopover(menu, anchor);
  focusFirst();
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
  if (make === MAKE.team) {
    editTeam('');
    return emit(EVENTS.openSettings, SECTION.teams);
  }
  // The worktree dialog is about the workspace in front.
  if (wsId && wsId !== state.activeId) switchWorkspace(wsId);
  openNewWorktree();
}

newButton.addEventListener('click', () => openNewMenu(newButton));

menu.addEventListener('click', e => {
  const kind = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-new-kind]'))?.dataset.newKind;
  if (kind) {
    shown = kind;
    draw();
    /** @type {HTMLElement | null} */ (kinds.querySelector(SHOWN_KIND))?.focus();
    return;
  }
  const entryEl = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-new]'));
  const make = entryEl?.dataset.new;
  if (make === MAKE.teamRun) return openTeamRunMenu(entryEl);
  const profile = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-profile]'))?.dataset.profile;
  if (!make && !profile) return;
  closePopover(menu);
  if (make) makeOther(make);
  else newTab({ profile, wsId: targetId() });
});

/**
 * The Start a team run submenu, beside its entry; the + menu stays open under it, and picking from it closes both.
 * @param {HTMLElement | null} entryEl
 */
function openTeamRunMenu(entryEl) {
  closeFlyout();
  if (!entryEl) return;
  // Closed by Left or Escape, the keys go back to its entry with the + menu still open.
  flyout = { el: showMenu(teamRunMenuItems(targetId()), entryEl, { side: SIDE.right, nested: true, onClose: () => { if (!menu.hidden) entryEl.focus(); } }), anchor: entryEl };
}

/** The submenu open from Start a team run, and its entry: one at a time. @type {{ el: HTMLElement, anchor: HTMLElement } | null} */
let flyout = null;

function closeFlyout() {
  const open = flyout;
  flyout = null;
  if (open && isOpen(open.el)) closePopover(open.el);
}

// The saved goals can arrive while the submenu is open (the first time): it shows them in its place.
on(EVENTS.savedGoals, () => {
  if (!flyout || !isOpen(flyout.el)) return;
  // The row the keys were on stays the one they are on: opening it again would put them on the first.
  const at = flyoutRows(flyout.el).indexOf(/** @type {HTMLElement} */ (menu.ownerDocument.activeElement));
  openTeamRunMenu(flyout.anchor);
  if (at >= 0 && flyout) flyoutRows(flyout.el)[at]?.focus();
});

/** The rows of the submenu, in order. @param {HTMLElement} el */
const flyoutRows = el => [.../** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(':scope > .menu-row'))];

menu.addEventListener('keydown', e => {
  // Right on that entry opens its submenu instead of going to the next kind.
  const onTeamRun = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[data-new="${MAKE.teamRun}"]`));
  if (onTeamRun && e.key === 'ArrowRight') {
    e.preventDefault();
    return openTeamRunMenu(onTeamRun);
  }
  const sideways = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
  const along = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if (!sideways && !along) return;
  e.preventDefault();
  if (sideways) {
    // Left and Right go through the kinds, with the keys staying on the entries.
    shown = KINDS[(KINDS.findIndex(k => k.id === shown) + sideways + KINDS.length) % KINDS.length].id;
    draw();
    focusFirst();
    return;
  }
  const rows = [.../** @type {NodeListOf<HTMLElement>} */ (items.querySelectorAll(MENU_ITEM))];
  rows[(rows.indexOf(/** @type {HTMLElement} */ (menu.ownerDocument.activeElement)) + along + rows.length) % rows.length]?.focus();
});
