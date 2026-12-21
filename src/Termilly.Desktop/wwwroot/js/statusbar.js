// @ts-check
// A terminal's status bar (Settings › Terminal › Status bar): what is this terminal's own. On the left the agent's
// session (its model, which opens the model picker, how full its context is, the cost), on the right the files the
// agent changed. The window's bar (windowbar.js) says the plan's limits and the workspace's repository and branch once,
// so here they show only where they differ (statusplace.js): another account's limits, a worktree's branch, or that
// the terminal left the workspace's folder. A terminal with nothing of its own to say has no bar. With "Colour by
// state" on, the bar takes the colour of what the agent is doing.

import { state, on, emit, runningAgent, wsById, isRemote, GROUPS, EVENTS } from './store.js';
import { setStatusBuilder } from './panes.js';
import { statusUsageHtml, usageOf, modelName, openUsage, sessionKind, sessionShown } from './claudeusage.js';
import { tabRepo, tabFolder } from './gitstatus.js';
import { windowRepo } from './worktreeplace.js';
import { repoHtml, branchHtml, aheadBehindHtml, folderName, CHEVRON_UP, BRANCH_ITEM } from './statusgit.js';
import { gitPart, isInside, GIT_PART } from './statusplace.js';
import { terminalBarsShown, noWindowBarFor } from './statusbarrules.js';
import { planLimits } from './plan.js';
import { showMenu } from './popups.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { cdLine } from './util.js';
import { openBranchPicker } from './branchpicker.js';
import { openModelPicker, pickedModel, picksModel, startModelOf, shownEffortOf } from './modelpicker.js';
import { effortLabel } from './agentmodels.js';
import { agentKind } from './agentkinds.js';
import { escapeHtml, ICONS } from './ui.js';
import { setHtmlIfChanged, targetOf, SIDE } from './dom.js';
import { updateSettings } from './preferences.js';
import { AGENT_STATE } from './constants.js';
import { tabCloneHtml } from './clonebar.js';

/** What the agent is doing, for the bar's colour and its word: working, waiting for you, or failed. */
const BAR_STATE = Object.freeze({ working: 'working', needs: 'needs', failed: 'failed' });
const STATE_WORDS = Object.freeze({ [BAR_STATE.working]: 'Working', [BAR_STATE.needs]: 'Needs you', [BAR_STATE.failed]: 'Failed' });

/**
 * What the bar's colour says, or null when it says nothing (the setting is off, or nothing is going on).
 * @param {Tab} tab
 */
function barState(tab) {
  if (!state.settings.terminal.statusStateColor) return null;
  switch (tab.agent?.state) {
    case AGENT_STATE.working: return BAR_STATE.working;
    case AGENT_STATE.needsInput: return BAR_STATE.needs;
    case AGENT_STATE.error: return BAR_STATE.failed;
    default: return null;
  }
}

/**
 * The model's name before the session's first reply says it: Codex's start model, else the agent's name.
 * @param {string} kind
 */
function startName(kind) {
  const start = startModelOf(kind);
  return start ? modelName(start) : agentKind(kind).short;
}

/**
 * Whether a terminal's bar carries the plan's limits itself: with no window bar for it (statusbarrules.js), or when
 * they aren't the ones the window's bar shows (an agent on another computer, another account).
 * @param {Tab} tab
 * @param {string} kind the agent (AGENT_KIND)
 */
const ownLimits = (tab, kind) => noWindowBarFor(tab, state.settings) || planLimits(kind, tab) !== planLimits(kind, null);

/**
 * The left side: the agent's model (a button: the model picker), then its usage. Before the first reply there's no
 * usage yet, and the model's button says the agent's name.
 * @param {Tab} tab
 */
function agentHtml(tab) {
  const kind = runningAgent(tab);
  if (!kind || !sessionShown(kind)) return '';
  const usage = usageOf(tab);
  // On a server or in WSL there's no transcript: the model its status line reported.
  const model = usage?.model ?? tab.claude?.model;
  const name = pickedModel(tab) ?? (model ? modelName(model) : startName(kind));
  const effort = effortLabel(shownEffortOf(tab, kind));
  const named = `<b>${escapeHtml(name)}</b>${effort ? `<span class="sb-effort">· ${escapeHtml(effort)}</span>` : ''}`;
  const word = barState(tab);
  return (word ? `<span class="sb-item sb-state"><i></i>${STATE_WORDS[word]}</span>` : '')
    + (picksModel(kind)
      ? `<button class="sb-item sb-model" data-sb="model" title="${escapeHtml(`${agentKind(kind).name}${model ? `: ${model}` : ''}. Click to change the model.`)}">${named}${CHEVRON_UP}</button>`
      : `<span class="sb-item sb-model" title="${escapeHtml(agentKind(kind).name)}">${named}</span>`)
    + statusUsageHtml(tab, state.settings.terminal.statusMeters !== false, ownLimits(tab, kind));
}

/**
 * The files the agent changed here (the list today's "N changed" button had), when the change preview keeps them.
 * @param {Tab} tab
 */
function changesHtml(tab) {
  const count = tab.changes?.length ?? 0;
  if (!(state.settings.changes.enabled && state.settings.changes.button && (count || tab.agentSeen))) return '';
  const title = count ? `Files the agent changed in this terminal (${count}). Click to see them.` : 'The agent hasn’t changed any files in this terminal yet';
  return `<button class="sb-item sb-changes${count ? '' : ' sb-none'}" data-sb="changes" title="${escapeHtml(title)}">${ICONS.rename}<span>${count}</span></button>`;
}

/** What the notice's button is called (data-sb), for the click that offers the way back. */
const OUTSIDE_ITEM = 'outside';

/**
 * Whether a cd can be typed into a terminal now: a shell at its prompt, not an agent nor a program that would take
 * the line for its own.
 * @param {Tab} tab
 */
const takesCommand = tab => !runningAgent(tab) && !tab.busy && !tab.running;

/**
 * That a terminal left its workspace's folder, and for where: a shell's at its prompt is a button that offers the way
 * back; otherwise it only says it.
 * @param {Tab} tab
 * @param {string} folder where it is now
 */
function outsideHtml(tab, folder) {
  const said = `${ICONS.warning}<span class="sb-outside-name">${escapeHtml(folderName(folder))}</span>`;
  const where = `Outside the workspace’s folder: ${folder}`;
  return !takesCommand(tab)
    ? `<span class="sb-item sb-outside" title="${escapeHtml(where)}">${said}</span>`
    : `<button class="sb-item sb-outside" data-sb="${OUTSIDE_ITEM}" title="${escapeHtml(`${where}\nClick to go back.`)}">${said}${CHEVRON_UP}</button>`;
}

/**
 * The right side: git, where this terminal's differs from what the window's bar says (statusplace.js).
 * @param {Tab} tab
 */
function gitHtml(tab) {
  const ws = wsById(tab.wsId);
  const own = tabRepo(tab);
  const folder = tabFolder(tab);
  const inside = isRemote(tab) || isInside(folder, ws?.cwd);
  switch (gitPart({ own, workspace: windowRepo(ws).repo, inside, ownWindow: noWindowBarFor(tab, state.settings) })) {
    case GIT_PART.full: return repoHtml(/** @type {import('./gitstatus.js').RepoState} */ (own));
    case GIT_PART.branch: return own ? aheadBehindHtml(own) + branchHtml(own) : '';
    case GIT_PART.outside: return outsideHtml(tab, folder ?? '') + (own ? branchHtml(own) : '');
    default: return '';
  }
}

/** @param {Tab} tab */
export function updateStatusBar(tab) {
  const bar = tab.view?.status;
  if (!bar) return;
  const shown = terminalBarsShown(state.settings) && !tab.virtual;
  const [left, right] = shown ? [agentHtml(tab), tabCloneHtml(tab) + changesHtml(tab) + gitHtml(tab)] : ['', ''];
  // Nothing of its own to say (a shell in the workspace's folder): no bar, the window's says the rest.
  const hidden = !left && !right;
  if (bar.hidden !== hidden) bar.hidden = hidden;
  if (bar.hidden) return;
  const colour = barState(tab) ?? '';
  if (bar.dataset.state !== colour) bar.dataset.state = colour;
  setHtmlIfChanged(bar, `${left}<span class="sb-fill"></span>${right}`);
}

/**
 * @param {Tab} tab
 * @param {MouseEvent} e
 */
function onClick(tab, e) {
  const item = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-sb]'));
  if (!item) return;
  e.stopPropagation();
  switch (item.dataset.sb) {
    case 'model': openModelPicker(tab, item, runningAgent(tab) ?? sessionKind(tab)); break;
    case 'usage': openUsage(tab, item); break;
    // js/changes.js lists them (it can't be imported from here without a cycle through the preview).
    case 'changes': emit(EVENTS.openChangedFiles, { tab, anchor: item }); break;
    case BRANCH_ITEM: openBranchPicker(tab, item); break;
    case OUTSIDE_ITEM: offerWayBack(tab, item); break;
  }
}

/**
 * The way back to the workspace's folder, for a shell that left it: a menu of one row, so a click on the bar alone
 * types nothing.
 * @param {Tab} tab
 * @param {HTMLElement} anchor
 */
function offerWayBack(tab, anchor) {
  const folder = wsById(tab.wsId)?.cwd;
  if (!folder || !takesCommand(tab)) return;
  showMenu([{ label: `Go back to ${folderName(folder)}`, action: () => send(PAGE.input, { id: tab.id, data: `${cdLine(folder)}\r` }) }], anchor, { side: SIDE.above });
}

setStatusBuilder(tab => {
  const bar = document.createElement('div');
  bar.className = 'pane-statusbar';
  bar.addEventListener('click', e => onClick(tab, e));
  // The bar isn't the terminal: a click on it shouldn't start a drag or a selection there.
  bar.addEventListener('mousedown', e => { if (targetOf(e).closest('[data-sb]')) e.preventDefault(); });
  // Assigned before updating, so the update finds it through the tab.
  /** @type {TabView} */ (tab.view).status = bar;
  updateStatusBar(tab);
  return bar;
});

// A plan change also emits usage for each agent. Build each bar once before
// layout, including detached windows whose parent may have paused its frames.
/** @type {Set<Tab>} */
const pending = new Set();
function flushBars() {
  const tabs = [...pending];
  pending.clear();
  for (const tab of tabs) if (state.tabs.get(tab.id) === tab) updateStatusBar(tab);
}
/** @param {Tab} tab */
function queueBar(tab) {
  if (!tab?.view?.status) return;
  if (!pending.size) queueMicrotask(flushBars);
  pending.add(tab);
}
const updateAll = () => { for (const tab of state.tabs.values()) queueBar(tab); };

on(EVENTS.tab, queueBar);
on(EVENTS.cwd, queueBar); // the shell moved: in or out of the workspace's folder
on(EVENTS.clones, updateAll); // a shell's clone got further
on(EVENTS.changes, queueBar);
on(EVENTS.claudeUsage, queueBar);
on(EVENTS.workspaces, updateAll); // a repository's state came, or the terminals moved
on(EVENTS.focus, updateAll); // the window's bar follows the terminal in use into its worktree: the others say what differs
on(EVENTS.planChanged, updateAll);
on(EVENTS.settings, () => {
  followLimits();
  updateAll();
});

/**
 * The plan's limits are read (Claude Code's status line, the refresh) while the bar shows either of its windows: the
 * setting that says so follows the two switches, also when an older settings file has it off.
 */
function followLimits() {
  const t = state.settings.terminal;
  const wanted = t.statusFiveHour !== false || t.statusWeek !== false;
  if (!!state.settings.agents.claudeLimits !== wanted) updateSettings(GROUPS.agents, { claudeLimits: wanted });
}
