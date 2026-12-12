// @ts-check
// Settings › Terminal: the default shell, scrollback, listening ports, agents, production safety, logs, recordings, triggers and the
// shell profiles. Notifications and sounds have their own page (notifications.js).

import { sys, SYSTEM_NAME } from '../host.js';
import { state, isSshProfile, activityChanged, emit, GROUPS, EVENTS } from '../store.js';
import { escapeHtml, ICONS, profileOptionsHtml } from '../ui.js';
import { environments } from '../environments.js';
import { updateSettings } from '../preferences.js';
import { row, seg, toggle, group, choices, flags, OFF_LABEL } from './controls.js';
import { SECTION } from './page.js';
import { triggerList, triggerActions, triggerClick, triggerChange, triggerInput } from './triggers.js';
import { shellList, profileActions, profileClick } from './profiles.js';
import { SETTING_VALUES } from '../constants.js';
import { targetOf } from '../dom.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { hiddenScrollback, costDisplay, agentLine, askView, taskView, agentWorkIn, agentBranchNames, agentWorktreeLimit, agentLimit, prodPaste, logFormat, linkClick, clipLimit, newTerminals } = SETTING_VALUES;

/** Clipboard's rows: keeping copies, from other apps too, after a restart, how many. */
const clipRows = () => row('Keep copies', 'Paste them again from the Clipboard panel (Ctrl+Shift+X).', toggle('clips.enabled'), { keywords: 'clipboard history copy paste' })
  + row('Copies from other apps', 'Not what password managers mark private.', toggle('clips.otherApps'), { keywords: 'clipboard history other apps' })
  + row('Keep after a restart', 'Encrypted on this PC. Secrets are never written and go after 10 minutes.', toggle('clips.keep'), { keywords: 'clipboard history restart encrypted' })
  + row('Clips kept', 'The oldest go first. Pinned clips don’t count.', seg('clips.limit', choices(clipLimit.all, String)), { keywords: 'clipboard history limit' });

/** The status bar's own switch, which the rows after it need. */
const STATUS_BAR = 'terminal.statusBar';
/** The autocomplete rows that need it on. */
const AUTOCOMPLETE = 'terminal.autocomplete';
/** The branch of a merged worktree can only go with it. */
const MERGE_REMOVES = 'agents.mergeRemovesWorktree';
/** The plan's two windows in the bar: with either on, Termilly reads the limits (agents.claudeLimits follows them, statusbar.js). */
const FIVE_HOUR = 'terminal.statusFiveHour';
const WEEK = 'terminal.statusWeek';

/** The status bar's rows: the bar itself, what's on it (each agent's session, the plan's limits, the branch), and how. */
const statusBarRows = () => row('Status bar', 'One for the window, and one under a terminal for what is its own.', toggle(STATUS_BAR), { keywords: 'status bar footer branch model context' })
  + row('Claude Code session', 'Model, context and tokens. Click the model to change it.', toggle('agents.claudeUsage'), { keywords: 'claude usage model context tokens', needs: STATUS_BAR })
  + row('Codex session', 'Model, context and tokens, from Codex’s session files.', toggle('agents.codexUsage'), { keywords: 'codex usage model context tokens openai', needs: STATUS_BAR })
  + row('Context', 'How full the agent’s context is.', toggle('terminal.statusContext'), { keywords: 'status bar context tokens', needs: STATUS_BAR })
  + row('5-hour usage', 'How much of your plan’s 5-hour limit is used.', toggle(FIVE_HOUR), { keywords: 'plan limit usage 5-hour session daily', needs: STATUS_BAR })
  + row('Weekly usage', 'How much of your plan’s weekly limit is used.', toggle(WEEK), { keywords: 'plan limit usage weekly week', needs: STATUS_BAR })
  + row('Keep limits up to date', 'Claude’s cost a tiny Haiku prompt, at most every 15 minutes.', toggle('agents.refreshLimits'), { keywords: 'plan limit usage refresh haiku 5-hour weekly', needs: `${STATUS_BAR},agents.claudeLimits` })
  + row('Meters', 'Context and limits as bars. Off: numbers only.', toggle('terminal.statusMeters'), { keywords: 'status bar meter numbers', needs: STATUS_BAR })
  + row('Colour by state', 'Working, needs you or failed.', toggle('terminal.statusStateColor'), { keywords: 'status bar colour color state working needs', needs: STATUS_BAR })
  + row('Git branch', 'With its changes and ↑↓. Click to switch.', toggle('interface.gitStatus'), { keywords: 'git branch dirty changes ahead behind upstream repository worktree switch', needs: STATUS_BAR });

/** Which shell new terminals start, where they open, and what the + menu offers. */
const shellRows = () => row('Default shell', 'For new terminals and Ctrl+Shift+T.', `
    <select class="field" data-setting="shells.defaultProfile">${profileOptionsHtml()}</select>`)
  + row('New terminals open', 'Beside the terminal in use, or as a tab.',
    seg('terminal.newTerminals', [[newTerminals.split, 'Beside'], [newTerminals.tab, 'As a tab']]), { keywords: 'new terminal open tab tabs split pane dock docked window beside default' })
  + row('Shell integration', 'Marks where each command starts and ends. New terminals only.', toggle('shells.integration'))
  + row('Containers and pods', 'Docker containers and Kubernetes pods in the + menu.', toggle('shells.dynamicSources'));

/** What a terminal keeps and shows around its output. */
const outputRows = () => row('Scrollback', 'Lines each terminal keeps.',
  seg('terminal.scrollback', [['1000', '1,000'], ['5000', '5,000'], ['10000', '10,000'], ['50000', '50,000']]))
  + row('Scrollback out of sight', 'Fewer lines in other workspaces, to save memory.',
    seg('session.hiddenScrollback', choices(hiddenScrollback.all, lines => (lines ? lines.toLocaleString('en-US') : 'Same'))))
  + row('Inline images', 'Pictures programs print (Sixel, iTerm2). New terminals only.', toggle('terminal.inlineImages'))
  + row('Line times', 'The time each line arrived. New terminals only.', toggle('terminal.lineTimes'), { keywords: 'time timestamp clock line column gutter' })
  + row('Line numbers', 'A number beside each line. New terminals only.', toggle('terminal.lineNumbers'), { keywords: 'line number count column gutter' })
  + row('Activity spinner', 'Spins while a command runs.', toggle('interface.showActivity'))
  + row('Listening ports', 'Ports a terminal’s programs listen on. Click one to open it.', toggle('terminal.ports'), { keywords: 'port server localhost dev listening url' });

/** Selecting, clicking links, pasting and the clipboard. */
const mouseRows = () => row('Copy on select', 'Selecting text copies it.', toggle('terminal.copyOnSelect'), { keywords: 'clipboard copy paste select mouse' })
  + row('Open web links', '', seg('terminal.linkClick', [[linkClick.ctrl, 'Ctrl+click'], [linkClick.click, 'Click']]), { keywords: 'link url web address browser open click hyperlink' })
  + row('Check before pasting several lines', 'Shows a preview first.', toggle('safety.pasteWarning'))
  + row('Let programs copy to the clipboard', 'Programs can set the clipboard (OSC 52), never read it.', toggle('terminal.programClipboard'));

/** Grey text from history, and the list's words. */
const autocompleteRows = () => row('Suggest commands from history', 'Grey text after the cursor. → takes it, Ctrl+→ one word.', toggle(AUTOCOMPLETE), { keywords: 'autocomplete suggest suggestion complete history ghost inline' })
  + row('Words on the screen in the list', 'The list (Ctrl+Shift+Space) also offers words on screen.', toggle('terminal.autocompleteScreenWords'), { keywords: 'autocomplete suggest list words screen', needs: AUTOCOMPLETE });

/** What agents report, what they may do, and how they show. */
const agentRows = () => row('Agent integration', 'Claude Code and Codex report what they’re doing. New terminals only.', toggle('agents.integration'))
  + row('Agents can read other terminals', 'Secrets are redacted.', toggle('agents.readDefault'), { keywords: 'agent read output mcp terminal other watch wait' })
  + row('Let scripts and agents type', 'They can open terminals and type into them.', toggle('agents.apiAllowInput'))
  + row('Agent cost', 'In the sidebar and the status bar.',
    seg('agents.costDisplay', [[costDisplay.cost, 'Dollars'], [costDisplay.tokens, 'Tokens'], [costDisplay.off, OFF_LABEL]]), { keywords: 'agent claude cost price dollars tokens spend usage budget' })
  + row('Agent activity line', 'What the agent is doing, under its row in the sidebar.',
    seg('agents.line', [[agentLine.on, 'On'], [agentLine.off, OFF_LABEL]]), { keywords: 'agent claude activity status line sidebar' })
  + row('Context aware terminal naming', 'Its agent names the first prompt in up to five words, until you name one.',
    toggle('agents.nameByTask'), { keywords: 'agent claude codex terminal name title task rename automatic context aware' })
  + row('New agents work in', 'A worktree is made at the first prompt. The chat box can change it.',
    seg('agents.workIn', [[agentWorkIn.folder, 'This folder'], [agentWorkIn.worktree, 'Their own worktree']]), { keywords: 'agent claude codex worktree branch folder parallel start new own' })
  + row('Branch names', '{task} is where the first prompt’s words go.',
    `<input class="field" data-setting-text="agents.branchNames" value="${escapeHtml(state.settings.agents.branchNames ?? '')}" placeholder="${agentBranchNames.default}" spellcheck="false" aria-label="Branch names">`,
    { keywords: 'agent worktree branch name prefix task' })
  + row('Worktrees at once', 'Past this many, no new worktree is made.',
    seg('agents.worktreeLimit', choices(agentWorktreeLimit.all, limit => (limit ? String(limit) : 'No limit'))), { keywords: 'agent worktree limit most parallel at once' })
  + row('After a merge, remove the worktree', 'Its terminal closes.', toggle(MERGE_REMOVES), { keywords: 'agent worktree merge remove clean up done' })
  + row('After a merge, delete the branch', '', toggle('agents.mergeDeletesBranch'), { keywords: 'agent worktree merge delete branch done', needs: MERGE_REMOVES })
  + row('Show a command as', 'Steps reads a chain out step by step. Also on the dialog’s switch.',
    seg('agents.askView', [[askView.command, 'Command'], [askView.steps, 'Steps']]), { keywords: 'agent claude permission ask command steps dialog preview' })
  + row('Live agents', 'Above this many, idle agents in other workspaces sleep.',
    seg('agents.limit', choices(agentLimit.all, limit => (limit ? String(limit) : 'No limit'))));

/** An agent's subagents and background tasks: where they're listed, and where one shows live. */
const backgroundTaskRows = () => row('Where to show background tasks', '',
  flags([['agents.tasksInSidebar', 'Workspace'], ['agents.tasksInBar', 'Terminal bar']]), { keywords: 'background task agent command running review test server sidebar chip bar' })
  + row('Show a task', '', seg('agents.taskView', [[taskView.beside, 'Beside the terminal'], [taskView.below, 'Below the terminal']]),
    { keywords: 'background task subagent live output viewer beside below split' });

/** A row per environment (production, staging) with its host patterns, comma-separated. */
function envPatternRows() {
  return environments().map(env => row(`${escapeHtml(env.label[0] + env.label.slice(1).toLowerCase())} hosts`,
    `Hosts that count as ${env.id === 'prod' ? 'production' : escapeHtml(env.label.toLowerCase())}; * matches anything.`,
    `<input class="field env-patterns" data-env="${escapeHtml(env.id)}" value="${escapeHtml((env.patterns ?? []).join(', '))}" spellcheck="false" style="--env:${env.color}">`,
    { keywords: 'production prod staging environment host pattern' })).join('');
}

/**
 * A comma-separated field as its entries.
 * @param {string} text
 */
const commaList = text => text.split(',').map(t => t.trim()).filter(Boolean);

/** @type {import('./page.js').Section} */
const TERMINAL = {
  id: SECTION.terminal,
  label: 'Terminal', icon: ICONS.terminal,
  html: () => group('Shell', shellRows())
    + group('Output', outputRows())
    + group('Mouse and clipboard', mouseRows())
    + group('Clipboard history', clipRows())
    + group('Autocomplete', autocompleteRows())
    + group('Agents', agentRows())
    + group('Background tasks', backgroundTaskRows())
    + group('Status bar', statusBarRows())
    + group('Production safety', row('Ask before pasting', 'Into a production terminal.',
        seg('safety.prodPaste', [[prodPaste.always, 'Always'], [prodPaste.multiline, 'Several lines or risky'], [prodPaste.dangerous, 'Risky words'], [prodPaste.never, 'Never']]), { keywords: 'production prod safety confirm paste rm drop delete' })
      + envPatternRows()
      + row('Tint the background', 'A faint wash of the environment’s colour.', toggle('safety.prodTint'), { keywords: 'production prod staging colour color' }))
    + group('Session logs', row('Folder', 'For Log to file, in a terminal’s menu.',
        `<input class="field" data-setting-text="logging.folder" value="${escapeHtml(state.settings.logging.folder ?? '')}" placeholder="Documents\\Termilly\\logs" spellcheck="false">`, { keywords: 'log logging record file audit session' })
      + row('Format', 'Plain text, or with escape codes.', seg('logging.format', [[logFormat.plain, 'Plain text'], [logFormat.raw, 'Raw']]), { keywords: 'log logging' })
      + row('Time on each line', '', toggle('logging.timestamps'), { keywords: 'log logging timestamp' })
      + row('Redact secrets', 'Replace tokens and passwords.', toggle('logging.redact'), { keywords: 'log logging secret password token' })
      + row('Always log these tags', 'Terminals with these tags, e.g. <b>prod</b>.', `<input class="field log-tags" value="${escapeHtml((state.settings.logging.tags ?? []).join(', '))}" placeholder="prod, audit" spellcheck="false">`, { keywords: 'log logging tag prod' })
      + row('Delete logs after', '', seg('logging.keepDays', [['0', 'Never'], ['30', '30 days'], ['90', '90 days'], ['365', 'A year']]), { keywords: 'log logging rotation cleanup' }))
    + group('Recordings', row('Recording folder', 'For .cast files. What you type is never saved.',
        `<input class="field" data-setting-text="recording.folder" value="${escapeHtml(state.settings.recording.folder ?? '')}" placeholder="Documents\\Termilly\\recordings" spellcheck="false">`, { keywords: 'record replay asciicast asciinema cast' })
      + row('Redact secrets', 'Replace tokens and passwords.', toggle('recording.redact'), { keywords: 'record secret' })
      + row('Record agent terminals', 'When its agent starts working.', toggle('recording.agents'), { keywords: 'record agent claude replay' })
      + row('Largest recording', 'It stops at this size.', seg('recording.maxMb', [['50', '50 MB'], ['100', '100 MB'], ['500', '500 MB']]), { keywords: 'record size cap' }))
    + group('Triggers', `${triggerList()}
        <p class="set-desc">Patterns matched against each new line.</p>`)
    + group('Your profiles', `${shellList('custom', { editable: true })}
        <button class="btn small" data-action="addProfile">${ICONS.plus}<span>Add profile</span></button>
        <p class="set-desc">Any command, with its own folder, variables and tags.</p>`)
    + group('Detected shells', `${shellList('local')}${shellList('wsl')}
        <p class="set-desc">${sys.name === SYSTEM_NAME.linux ? 'Your login shell and the shells in /etc/shells.' : 'PowerShell, Command Prompt, Git Bash and WSL on this PC.'}</p>`)
    + group('SSH hosts', `${shellList('ssh')}
        <p class="set-desc">${state.profiles.some(p => isSshProfile(p)) ? 'From <code>~/.ssh/config</code>. Hosts named like production are tagged prod.' : 'Add <code>Host</code> entries to <code>~/.ssh/config</code> to see them here.'}</p>`),
  actions: { ...triggerActions, ...profileActions },
  click: e => triggerClick(e) || profileClick(e),
  change(e) {
    if (triggerChange(e)) return true;
    if (targetOf(e).matches('input.log-tags')) {
      updateSettings(GROUPS.logging, { tags: commaList(/** @type {HTMLInputElement} */ (e.target).value) });
    }
    if (targetOf(e).matches('input.env-patterns')) {
      const patterns = commaList(/** @type {HTMLInputElement} */ (e.target).value);
      updateSettings(GROUPS.safety, { environments: environments().map(env => (env.id === targetOf(e).dataset.env ? { ...env, patterns } : env)) });
    }
  },
  input: triggerInput,
  changed(key) {
    if (key === 'interface.showActivity' || key === 'agents.tasksInSidebar') for (const tab of state.tabs.values()) activityChanged(tab, true);
    if (key === 'agents.nameByTask') for (const tab of state.tabs.values()) emit(EVENTS.tab, tab);
  },
};

export default TERMINAL;
