// @ts-check
// Settings › Agents: what agents report and cost, what they may do, what they're told (js/settings/agentguides.js),
// the worktrees they work in, and their background tasks. How agents look is in Appearance; their session on a terminal's bar is in Terminal › Status bar.

import { state, activityChanged, emit, EVENTS } from '../store.js';
import { escapeHtml, ICONS } from '../ui.js';
import { row, seg, toggle, group, choices, flags, OFF_LABEL } from './controls.js';
import { SECTION } from './page.js';
import { LOOK_PICK, AGENT_LINE_LABEL, AGENT_LINE_SETTING } from './sidebarlook.js';
import { SETTING_VALUES } from '../constants.js';
import { KIND_WORD } from '../worktreeroutes.js';
import { ALWAYS_UPDATE } from '../worktreedonerules.js';
import { CHILD_CARD_CHOICES } from '../childcardmenu.js';
import { guidesHtml, refreshGuides, guidesClick, guidesInput } from './agentguides.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { agentLine, askView, taskView, agentBranchNames, agentWorktreeLimit, agentLimit, finishSuggest, mergeKind, afterMerge } = SETTING_VALUES;

/** What agents report, and how much of it shows. */
const generalRows = () => row('Agent integration', 'Claude Code and Codex report what they’re doing. New terminals only.', toggle('agents.integration'))
  + row(LOOK_PICK.cost.label, 'In the sidebar and the status bar.', LOOK_PICK.cost.control(), { keywords: 'agent claude cost price dollars tokens spend usage budget' })
  + row(AGENT_LINE_LABEL, 'What the agent is doing, under its row in the sidebar.',
    seg(AGENT_LINE_SETTING, [[agentLine.on, 'On'], [agentLine.off, OFF_LABEL]]), { keywords: 'agent claude activity status line sidebar' })
  + row('Context aware terminal naming', 'Its agent names the terminal, until you name one, and shortens its prompts in lists.',
    toggle('agents.nameByTask'), { keywords: 'agent claude codex terminal name title task rename automatic context aware' })
  + row('Live agents', 'Above this many, idle agents in other workspaces sleep.',
    seg('agents.limit', choices(agentLimit.all, limit => (limit ? String(limit) : 'No limit'))));

/** What agents may do to other terminals, and how what they ask for reads. */
const mayRows = () => row('Agents can read other terminals', 'Secrets are redacted.', toggle('agents.readDefault'), { keywords: 'agent read output mcp terminal other watch wait' })
  + row('Let scripts and agents type', 'They can open terminals and type into them.', toggle('agents.apiAllowInput'))
  + row('Show a command as', 'Steps reads a chain out step by step. Also on the dialog’s switch.',
    seg('agents.askView', [[askView.command, 'Command'], [askView.steps, 'Steps']]), { keywords: 'agent claude permission ask command steps dialog preview' });

/**
 * The worktrees agents work in: their branches' names, how many, and what a merge leaves. Whether a workspace's
 * agents get one each is the workspace's to say (its menu, and New workspace).
 */
const worktreeRows = () => row('Branch names', '{task} is where the first prompt’s words go.',
    `<input class="field" data-setting-text="agents.branchNames" value="${escapeHtml(state.settings.agents.branchNames ?? '')}" placeholder="${agentBranchNames.default}" spellcheck="false" aria-label="Branch names">`,
    { keywords: 'agent worktree branch name prefix task' })
  + row('Worktrees at once', 'Past this many, no new worktree is made.',
    seg('agents.worktreeLimit', choices(agentWorktreeLimit.all, limit => (limit ? String(limit) : 'No limit'))), { keywords: 'agent worktree limit most parallel at once' })
  + finishRows();

/** Where the work goes when an agent is done in a worktree: the done card's first pick, how it merges, what a merge leaves. */
const finishRows = () => row('When an agent is done, suggest', 'The card picks this first. Last used remembers your pick per repository.',
    seg('agents.finishSuggest', [[finishSuggest.merge, 'Merge here'], [finishSuggest.pullRequest, 'Pull request'], [finishSuggest.last, 'Last used']]),
    { keywords: 'agent worktree done card suggest merge pull request last' })
  + row('Merge kind', '', seg('agents.mergeKind', mergeKind.all.map(kind => [kind, KIND_WORD[kind]])),
    { keywords: 'agent worktree merge squash rebase kind' })
  + row(ALWAYS_UPDATE, 'Merge brings in new commits from the branch it goes into, then merges.', toggle('agents.updateBeforeMerge'),
    { keywords: 'agent worktree merge auto update automatically new commits behind git' })
  + row('After a merge', 'Keep working leaves the worktree for more rounds.',
    seg('agents.afterMerge', [[afterMerge.keep, 'Keep the worktree'], [afterMerge.remove, 'Remove it'], [afterMerge.removeBranch, 'Remove it and the branch']]),
    { keywords: 'agent worktree merge remove clean up delete branch done' })
  + row('Show a child terminal’s done card in', 'A worker’s is always in the parent’s chat.',
    seg('agents.childCard', CHILD_CARD_CHOICES),
    { keywords: 'agent worktree done card child parent terminal merge where started from' })
  + row('Pull requests start as drafts', '', toggle('agents.draftPullRequests'), { keywords: 'agent worktree pull request draft github' });

/** An agent's subagents and background tasks: where they're listed, and where one shows live. */
const backgroundTaskRows = () => row('Where to show background tasks and agents', '',
  flags([['agents.tasksInSidebar', 'Workspace'], ['agents.tasksInBar', 'Terminal bar']]), { keywords: 'background task agent command running review test server sidebar chip bar' })
  + row('Show a task', '', seg('agents.taskView', [[taskView.beside, 'Beside the terminal'], [taskView.below, 'Below the terminal']]),
    { keywords: 'background task subagent live output viewer beside below split' });

/** @type {import('./page.js').Section} */
const AGENTS = {
  id: SECTION.agents,
  label: 'Agents', icon: ICONS.agents,
  html: () => group('General', generalRows())
    + group('What agents may do', mayRows())
    + group('Guides', guidesHtml())
    + group('Worktrees', worktreeRows())
    + group('Background tasks and agents', backgroundTaskRows()),
  // Not on shown: that follows every redraw, and this redraws.
  refresh: refreshGuides,
  opened: refreshGuides,
  click: guidesClick,
  input: guidesInput,
  changed(key) {
    if (key === 'agents.tasksInSidebar') for (const tab of state.tabs.values()) activityChanged(tab, true);
    if (key === 'agents.nameByTask') for (const tab of state.tabs.values()) emit(EVENTS.tab, tab);
  },
};

export default AGENTS;
