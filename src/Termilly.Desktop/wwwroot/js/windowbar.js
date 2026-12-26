// @ts-check
// The window's status bar, under everything (Settings › Terminal › Status bar): what every terminal's bar used to
// repeat, said once. Termilly's logo (a menu: Settings, the website's pages, the update check), its version, how many
// agents work and wait for you, each agent's plan limits (the account signed in on this PC), and on the right the
// clones under way (js/clonebar.js), the repository and branch of the workspace on screen, which opens the branch picker, then the app's zoom between - and +.
// A terminal's own bar (statusbar.js) keeps what is its own.

import { state, on, emit, activeWs, runningAgent, isRemote, EVENTS } from './store.js';
import { planItemsHtml, sessionShown, openUsage } from './claudeusage.js';
import { planLimits } from './plan.js';
import { shownWindowRepo } from './worktreeplace.js';
import { openBranchPicker } from './branchpicker.js';
import { repoHtml, branchHtml, aheadBehindHtml, folderName, BRANCH_ITEM } from './statusgit.js';
import { windowCounts } from './windowcounts.js';
import { watchNotes } from './inbox.js';
import { agentKind } from './agentkinds.js';
import { onUpdateStatus, updateStatus, checkForUpdatesAloud, placeUpdateNotice } from './update.js';
import { APP_LOGO } from './applogo.js';
import { APP_MENU, APP_COMMAND } from './appmenurules.js';
import { showMenu } from './popups.js';
import { giftStar } from './giftstar.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { byId, setHtmlIfChanged, targetOf, SIDE } from './dom.js';
import { AGENT_KIND, SETTING_VALUES } from './constants.js';
import { windowBarShown } from './statusbarrules.js';
import { zoomStepsHtml, zoomOf } from './zoomrules.js';
import { ZOOM_CONTROLS } from './zoomsteps.js';
import { viewSwitchHtml, onViewSwitchClick } from './viewswitch.js';
import { windowClonesHtml, openCloneList, CLONES_ITEM } from './clonebar.js';

const bar = byId('window-statusbar');

/** The bar's items the new version's notice follows: the running version, else the logo's button. */
const VERSION_ITEM = '.sb-version';
const APP_BUTTON_ITEM = '.sb-app';

/** What the logo's button is called (data-sb), for the click that opens Termilly's menu. */
const APP_ITEM = 'app';

const APP_BUTTON = `<button class="sb-item sb-app" data-sb="${APP_ITEM}" title="Termilly">${APP_LOGO}</button>`;

/** What a row of the menu does in the app. @type {Record<string, () => void>} */
const APP_RUNS = {
  [APP_COMMAND.settings]: () => emit(EVENTS.openSettings),
  [APP_COMMAND.star]: giftStar,
  [APP_COMMAND.update]: checkForUpdatesAloud,
};

/**
 * A row of the menu as showMenu takes it: a submenu, what it does in the app, or the page it opens.
 * @param {import('./appmenurules.js').AppMenuRow} row
 * @returns {import('./popups.js').MenuItem}
 */
const appMenuItem = row => ({
  label: row.label,
  icon: /** @type {Record<string, string>} */ (ICONS)[row.icon],
  ...(row.rows
    ? { submenu: () => (row.rows ?? []).map(appMenuItem) }
    : { action: row.command ? APP_RUNS[row.command] : () => send(PAGE.openUrl, { url: row.url }) }),
});

/** @param {HTMLElement} anchor the logo's button */
function openAppMenu(anchor) {
  showMenu(APP_MENU.map(appMenuItem), anchor, { side: SIDE.above });
}

/** The agents whose plan limits the bar shows, in this order. */
const LIMIT_AGENTS = [AGENT_KIND.claude, AGENT_KIND.codex];

/**
 * A terminal on this computer that runs an agent, or undefined: the bar says an agent's limits while one is open.
 * @param {string} kind the agent (AGENT_KIND)
 */
const terminalOf = kind => [...state.tabs.values()].find(tab => !tab.virtual && !isRemote(tab) && runningAgent(tab) === kind);

/** How many terminals work and how many things wait for the user, each left out at none. */
function countsHtml() {
  const { working, needs } = windowCounts();
  return (working ? `<span class="sb-item sb-count" data-count="working" title="Terminals working, on every computer"><i></i>${working} working</span>` : '')
    + (needs ? `<span class="sb-item sb-count" data-count="needs" title="Waiting for you in the notification center"><i></i>${needs} ${needs === 1 ? 'needs' : 'need'} you</span>` : '');
}

/**
 * An agent's plan limits, after its badge; nothing while no terminal runs it here, or none came yet.
 * @param {string} kind the agent (AGENT_KIND)
 */
function limitsHtml(kind) {
  if (!terminalOf(kind) || !sessionShown(kind)) return '';
  const items = planItemsHtml(kind, state.settings.terminal.statusMeters !== false, null);
  return items ? `<span class="sb-sep"></span><span class="sb-limits" data-kind="${kind}"><span class="sb-item sb-who">${badgeHtml({ icon: agentKind(kind).icon }, undefined, agentKind(kind).name)}</span>${items}</span>` : '';
}

/** The repository of the workspace on screen, or null. */
const shownRepo = () => shownWindowRepo().repo;

/**
 * The git part while the terminal in use works in a worktree: whose worktree it is, then its branch.
 * @param {import('./gitstatus.js').RepoState} repo the worktree
 * @param {import('./gitstatus.js').RepoState} base the workspace's repository
 */
const worktreeHtml = (repo, base) => `${aheadBehindHtml(repo)}<span class="sb-sep"></span><span class="sb-item sb-worktree" title="${escapeHtml(repo.root)}">${escapeHtml(`worktree of ${base.detached || !base.branch ? folderName(base.root) : base.branch}`)}</span><span class="sb-sep"></span>${branchHtml(repo)}`;

/** The app's zoom at the bar's end: - and + around the percentage, which goes back to 100%. */
const zoomHtml = () => `<span class="sb-sep"></span><span class="sb-zoom">${zoomStepsHtml(zoomOf(state.settings), 'sb-item')}</span>`;

/** The Tiles / Focus switch, when it's placed here. */
function switchHtml() {
  const html = viewSwitchHtml(SETTING_VALUES.viewSwitchPlace.status, activeWs());
  return html && `<span class="sb-sep"></span>${html}`;
}

/** Which of the zoom's controls the keyboard is on (its selector), if one of the bar's. */
const zoomControlInUse = () => ZOOM_CONTROLS.find(control => bar.contains(document.activeElement) && document.activeElement?.matches(control));

function update() {
  bar.hidden = !windowBarShown(state.settings);
  const inUse = zoomControlInUse();
  // No bar: the new version's notice is the title bar's.
  if (bar.hidden) return void placeUpdateNotice(null);
  const version = updateStatus.current;
  const { repo, base } = shownWindowRepo();
  setHtmlIfChanged(bar, APP_BUTTON + (version ? `<span class="sb-item sb-version" title="${escapeHtml(`Termilly ${version}`)}">${escapeHtml(version)}</span>` : '')
    + countsHtml() + LIMIT_AGENTS.map(limitsHtml).join('')
    + `<span class="sb-fill"></span>${windowClonesHtml()}${repo ? (base ? worktreeHtml(repo, base) : repoHtml(repo)) : ''}${switchHtml()}${zoomHtml()}`);
  // The keyboard stays on the zoom button it was on, drawn anew with the new percentage: Enter goes on stepping.
  if (inUse && !zoomControlInUse()) /** @type {HTMLElement | null} */ (bar.querySelector(inUse))?.focus();
  // The new version's notice follows the running version (or the logo, until the version is known).
  placeUpdateNotice(bar.querySelector(VERSION_ITEM) ?? bar.querySelector(APP_BUTTON_ITEM));
}

bar.addEventListener('click', e => {
  if (onViewSwitchClick(e)) return;
  const item = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-sb]'));
  if (!item) return;
  if (item.dataset.sb === APP_ITEM) return void openAppMenu(item);
  if (item.dataset.sb === BRANCH_ITEM) return void openBranchPicker(null, item, shownRepo());
  if (item.dataset.sb === CLONES_ITEM) return void openCloneList(item);
  const kind = /** @type {HTMLElement | null} */ (item.closest('[data-kind]'))?.dataset.kind;
  // The details of a terminal on the same account as the bar's figures, so the two agree.
  const tab = kind ? [...state.tabs.values()].find(t => !t.virtual && runningAgent(t) === kind && planLimits(kind, t) === planLimits(kind, null)) : undefined;
  if (tab) openUsage(tab, item);
});

/** One redraw however many things changed at once. */
let asked = false;
function later() {
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => { asked = false; update(); });
}

update();
on(EVENTS.tab, later);
on(EVENTS.tabClosed, later);
on(EVENTS.focus, later); // the terminal in use may be in a worktree: the bar follows it there (js/worktreeplace.js)
on(EVENTS.workspaces, later); // a repository's state came, the workspace on screen changed, a terminal opened or closed
on(EVENTS.planChanged, later);
on(EVENTS.claudeUsage, later);
on(EVENTS.settings, later);
on(EVENTS.computers, later); // a paired computer's terminals started or stopped working
on(EVENTS.clones, later); // a clone started, got further or ended
watchNotes(later); // what needs you, as the notification center counts it
onUpdateStatus(later);
