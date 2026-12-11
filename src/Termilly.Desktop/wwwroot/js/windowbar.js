// @ts-check
// The window's status bar, under everything (Settings › Terminal › Status bar): what every terminal's bar used to
// repeat, said once. Termilly's logo (a menu: Settings, the website's pages, the update check), its version, how many agents work and wait for you, each agent's plan limits (the account
// signed in on this PC), and on the right the repository and branch of the workspace on screen, which opens the branch
// picker. A terminal's own bar (statusbar.js) keeps what is its own.

import { state, on, emit, runningAgent, wsById, isRemote, EVENTS } from './store.js';
import { planItemsHtml, sessionShown, openUsage } from './claudeusage.js';
import { planLimits } from './plan.js';
import { workspaceRepo } from './gitstatus.js';
import { openBranchPicker } from './branchpicker.js';
import { repoHtml, BRANCH_ITEM } from './statusgit.js';
import { agentCounts } from './statusplace.js';
import { agentKind } from './agentkinds.js';
import { onUpdateStatus, updateStatus, checkForUpdates, titlebarLogo } from './update.js';
import { APP_MENU, APP_COMMAND } from './appmenurules.js';
import { showMenu } from './popups.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { escapeHtml, ICONS } from './ui.js';
import { byId, setHtmlIfChanged, targetOf, SIDE } from './dom.js';
import { AGENT_KIND } from './constants.js';

const bar = byId('window-statusbar');

/** What the logo's button is called (data-sb), for the click that opens Termilly's menu. */
const APP_ITEM = 'app';

/** The title bar's logo, the same drawing, at the bar's size (statusbar.css). */
const logo = /** @type {Element} */ (titlebarLogo().cloneNode(true));
logo.classList.add('sb-logo');
const APP_BUTTON = `<button class="sb-item sb-app" data-sb="${APP_ITEM}" title="Termilly" >${logo.outerHTML}</button>`;

/** What a row of the menu does in the app. @type {Record<string, () => void>} */
const APP_RUNS = {
  [APP_COMMAND.settings]: () => emit(EVENTS.openSettings),
  [APP_COMMAND.update]: checkForUpdates,
};

/** @param {HTMLElement} anchor the logo's button */
function openAppMenu(anchor) {
  showMenu(APP_MENU.map(row => ({
    label: row.label,
    icon: /** @type {Record<string, string>} */ (ICONS)[row.icon],
    action: row.command ? APP_RUNS[row.command] : () => send(PAGE.openUrl, { url: row.url }),
  })), anchor, { side: SIDE.above });
}

/** The agents whose plan limits the bar shows, in this order. */
const LIMIT_AGENTS = [AGENT_KIND.claude, AGENT_KIND.codex];

/**
 * A terminal on this computer that runs an agent, or undefined: the bar says an agent's limits while one is open.
 * @param {string} kind the agent (AGENT_KIND)
 */
const terminalOf = kind => [...state.tabs.values()].find(tab => !tab.virtual && !isRemote(tab) && runningAgent(tab) === kind);

/** How many agents work and how many wait for the user, each left out at none. */
function countsHtml() {
  const { working, needs } = agentCounts(state.tabs.values());
  return (working ? `<span class="sb-item sb-count" data-count="working" title="Agents working, in every workspace"><i></i>${working} working</span>` : '')
    + (needs ? `<span class="sb-item sb-count" data-count="needs" title="Agents waiting for you, in every workspace"><i></i>${needs} ${needs === 1 ? 'needs' : 'need'} you</span>` : '');
}

/**
 * An agent's plan limits, after its name; nothing while no terminal runs it here, or none came yet.
 * @param {string} kind the agent (AGENT_KIND)
 */
function limitsHtml(kind) {
  if (!terminalOf(kind) || !sessionShown(kind)) return '';
  const items = planItemsHtml(kind, state.settings.terminal.statusMeters !== false, null);
  return items ? `<span class="sb-sep"></span><span class="sb-limits" data-kind="${kind}"><span class="sb-item sb-who">${escapeHtml(agentKind(kind).short)}</span>${items}</span>` : '';
}

/** The repository of the workspace on screen, or null. */
const shownRepo = () => workspaceRepo(wsById(state.activeId));

function update() {
  bar.hidden = state.settings.terminal.statusBar === false;
  if (bar.hidden) return;
  const version = updateStatus.current;
  const repo = shownRepo();
  setHtmlIfChanged(bar, APP_BUTTON + (version ? `<span class="sb-item sb-version" title="${escapeHtml(`Termilly ${version}`)}">${escapeHtml(version)}</span>` : '')
    + countsHtml() + LIMIT_AGENTS.map(limitsHtml).join('')
    + `<span class="sb-fill"></span>${repo ? repoHtml(repo) : ''}`);
}

bar.addEventListener('click', e => {
  const item = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-sb]'));
  if (!item) return;
  if (item.dataset.sb === APP_ITEM) return void openAppMenu(item);
  if (item.dataset.sb === BRANCH_ITEM) return void openBranchPicker(null, item, shownRepo());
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
on(EVENTS.workspaces, later); // a repository's state came, the workspace on screen changed, a terminal opened or closed
on(EVENTS.planChanged, later);
on(EVENTS.claudeUsage, later);
on(EVENTS.settings, later);
onUpdateStatus(later);
