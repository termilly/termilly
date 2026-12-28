// @ts-check
// To do (the title bar's button, or Ctrl+Shift+K): one list at a time, in a panel docked on an edge or in a window of its
// own. A list opens where it was asked for (a terminal's or workspace's mark, their menus), the title bar's button opens
// the one in front, and the name in the panel's header picks another. It stays on its list as terminals change.
// A list's note stays a note, in a text box above its tasks; its right-click menu turns lines of it into tasks. Tasks
// took over from notes, so only a list with a note shows it and its button: emptied, both go, and a new list has neither.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, on, emit, persist, newId, wsById, tabsOf, tabTitle, shellTitle, EVENTS } from './store.js';
import { DETACH_LABEL, focusTab } from './panes.js';
import { addPanel } from './panelplaces.js';
import {
  AGENT_COMMAND, agentWorking, folderOfList as folderOf, implementPlace, cantImplement, offersImplement, implementing, ALREADY_IMPLEMENTING, isOnGitHub, checkRepo, keepIssue,
  anotherRound, sendTaskBack, planOf, offersChanges, showChanges, workTerminal,
} from './todoactions.js';
import { stopRun } from './todorun.js';
import { openImplementTasks } from './implementwindow.js';
import { implementsByPrompt } from './implementstart.js';
import { waitOf, startWaiting, dontStart } from './implementjobs.js';
import { teamRunHolding, teams } from './teamstate.js';
import { TEAM_ICON } from './teamviews.js';
import { taskStartItems, workspaceOfOwner } from './teamstartentry.js';
import { LOCKED_WHY, holdsKey } from './todolock.js';
import { splitSteps, stepCount, withoutStep, withStep, STEPS_HEADING } from './todosteps.js';
import { menuTargets, TaskSelection } from './todoselect.js';
import { clearsSelected, clearLabel, doneMenuEntries, DONE_WHY, sayDone } from './tododone.js';
import { revealSteps, RevealFocus } from './todoreveal.js';
import { tasksWord } from './todobulk.js';
import { agentKind } from './agentkinds.js';
import { IMPLEMENT_WITH, stageWords, verdictOf, planWords } from './todoplan.js';
import { answerAsk, allowWaiting, ASK } from './todoask.js';
import { openTagManager } from './todotags.js';
import { listItems, dotHtml } from './todomenu.js';
import { tagCompletion } from './todotagcomplete.js';
import { TaskPage, PAGE_ACTION, PAGE_STATE, notesOf } from './todopage.js';
import { FILE_ACTION, clipHtml, openAttached } from './todofileview.js';
import { addTaskWith, attach, initTaskFiles } from './todofiles.js';
import { filesWord, pastedFiles, pastedName, titleOfFile } from './todofilenames.js';
import { openTaskLink, pathsIn } from './todolinks.js';
import { linkedHtml, LINK, LINK_SELECTOR } from './todotext.js';
import { wireDrops } from './tododrop.js';
import { sourceFollower } from './todofollow.js';
import { escapeHtml, cssColor, tabBadgeHtml, badgeHtml, ICONS } from './ui.js';
import { byId, find, targetOf, WORKSPACE_ID, DOCK_GRIP, PANEL_HEAD, DOCK_AWAY, TASK_DRAG, MOVE_EFFECT } from './dom.js';
import { DETACH_ENTRY, PIN_PLACE, PINS, PINS_HTML, menuButtonHtml, drawPins, wirePins, wireTitleMenu, withPins } from './titlepins.js';
import { showMenu, openPopover, closePopover, isOpen, closeAll, SEPARATOR } from './popups.js';
import { showToast, toastHere, TOAST, UNDO } from './toasts.js';
import { setNote } from './notes.js';
import { choiceDialog, confirmDialog, CHOICE } from './dialogs.js';
import { KEY_ID } from './keymap.js';
import { copyOut, textBoxMenu } from './textmenu.js';
import { COPY_LABEL } from './termclipboard.js';
import { dockPanel } from './dockpanel.js';
import { NOTEPAD_DOCK, TODO_DOCK } from './sidebardock.js';
import { TAG_LIST, swatchesHtml } from './tagpicker.js';
import {
  parseTask, takeTags, tasksFromLines, splitNote, tagOfHeading, openCount, tagsIn, withTags, retag, moveBefore, labelsForTags, issueBody, treeRows, found,
  detailLines, statusOf, tickSub, taskMatches, inPlace, taskButtons, TASK_BUTTON, TASK_STATUS, STATUS_NAME, IMPLEMENT_LABEL,
} from './todolist.js';
import {
  LIST_KIND, listOf, noteTarget, sameList, listInFront, sourceInFront, openInFront, terminalList, workspaceList, addTasks, updateTask,
  removeTask, moveTasks, reorderTasks, todoTags, tagColor, setTagColor, nextTagColor, moveHostTasks, setStatus, findTask,
} from './todo.js';

import { registerTool, lentTool, showHere, takeOut, isWide as isToolWide } from './workspacetools.js';
import { placeEntries, wireWidth, WIDTH_HTML } from './workspacetoolmenu.js';
import { TOOL } from './workspacetoolrules.js';
import { registerWindow, WINDOW } from './windowlist.js';

/** @typedef {import('./todo.js').ListRef} ListRef */

const NAME = 'To do';
/**
 * Each status's mark, on its selector: a ring, half filled while it's worked on, with a dot when it waits for review, ticked
 * when done. Drawn for 16px at a 1px stroke.
 * @type {Readonly<Record<string, string>>}
 */
const STATUS_ICON = Object.freeze({
  [TASK_STATUS.open]: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/></svg>',
  [TASK_STATUS.progress]: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor"/></svg>',
  [TASK_STATUS.review]: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.5" fill="currentColor" stroke="none"/></svg>',
  [TASK_STATUS.done]: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="currentColor" stroke="none"/><path class="td-tick" d="M5.25 8.25l1.75 1.75 3.75-4"/></svg>',
});
/** In progress's mark while an agent is at work on the task (agentWorking): a faint ring with an arc going round it. */
const WORKING_ICON = '<svg class="td-spinner" viewBox="0 0 16 16"><circle class="td-spin-track" cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5"/></svg>';
/** A tag picker's colour field. */
const COLOR_INPUT = 'color';
/** A workspace's own list, in the picker. */
/** What the code finds in the panel. */
const TASK = '.td-task';
const TASK_TEXT = '.td-text';
/** The word on the button that clears active tasks, and in its question's title: Delete for those selected. */
const CLEAR_WORD = Object.freeze({ shown: 'Clear', mine: 'Delete' });
/** What in a task's row does something of its own, so a double click there doesn't open its page. */
const ROW_CONTROL = `button, input, .td-acts, ${LINK_SELECTOR}`;
/** A task found in another list, while searching every list. */
const ELSEWHERE = '[data-elsewhere]';
/** How wide its own window has to be for a task's page beside the list, and the panel's class while it is (css/todopage.css). */
const WIDE_PX = 720;
const WIDE = 'td-wide';
const ISSUE_TITLE = '.td-issue-title';
const ISSUE_BODY = '.td-issue-body';
const WINDOW_KEY = 'todo';
/** What its controls do (data-td). */
const ACTION = Object.freeze({
  pick: 'pick', pin: 'pin', close: 'close', fold: 'fold', tag: 'tag', more: 'more',
  label: 'label', create: 'create', backToList: 'backToList', pickTags: 'pickTags', dropTag: 'dropTag',
  dropAddTag: 'dropAddTag',
  implement: 'implement', issue: 'issue', openIssue: 'openIssue', status: 'status', agentTerminal: 'agentTerminal', accept: 'accept', reopen: 'reopen', round: 'round',
  edit: 'edit', remove: 'remove', openPage: 'openPage', stopRun: 'stopRun', scope: 'scope', clearSearch: 'clearSearch', searchToggle: 'searchToggle',
  changes: 'changes', allow: 'allow', allowAll: 'allowAll', deny: 'deny', filter: 'filter', foldActive: 'foldActive', clearActive: 'clearActive', clearDone: 'clearDone',
  implementAll: 'implementAll', openTeamRun: 'openTeamRun', startWaiting: 'startWaiting', dontStart: 'dontStart',
});
/** What changes a task: refused while a team run holds it (js/todolock.js). */
const CHANGES = new Set(/** @type {string[]} */ ([ACTION.edit, ACTION.remove, ACTION.implement, ACTION.round, ACTION.issue, ACTION.status, ACTION.accept, ACTION.reopen,
  PAGE_ACTION.attach, PAGE_ACTION.tick, PAGE_ACTION.removeStep, PAGE_ACTION.sendBack, PAGE_ACTION.sendNow, FILE_ACTION.remove]));
/** Whether a team run holds a task, so it can't be changed. @param {TodoTask} task */
const locked = task => !!teamRunHolding(task);
/** What edits a task's own words, steps and files: refused on a done one too, which can still be reopened or deleted. */
const EDITS = new Set(/** @type {string[]} */ ([ACTION.edit, PAGE_ACTION.attach, PAGE_ACTION.tick, PAGE_ACTION.removeStep, FILE_ACTION.remove]));
/** Why a task can't be edited now; empty when it can. @param {TodoTask} task */
const notEditable = task => (locked(task) ? LOCKED_WHY : task.done ? DONE_WHY : '');
/** Whether a control's action isn't for this task now. @param {string} action @param {TodoTask} task */
const refused = (action, task) => (CHANGES.has(action) && locked(task)) || (EDITS.has(action) && !!notEditable(task));
/** Why Implement on many selected tasks is off. */
const NO_OPEN_SELECTED = 'No open task is selected';
/** How long after the last key a note is saved. */
const NOTE_SAVE_MS = 400;
/** The most a note's box grows to before it scrolls (rows). */
const NOTE_MAX_ROWS = 12;
const NOTE_LINE_PX = 20;
const NOTE_PADDING_PX = 12;

const panel = document.createElement('aside');
panel.className = 'notepad-panel todo-panel';
panel.hidden = true;
panel.innerHTML = `
  <div class="${DOCK_GRIP}" title="Drag to resize"></div>
  <div class="files-head">
    <span class="title-icon td-icon"></span>
    <span class="title-menu"><span class="files-title">${NAME}</span>${menuButtonHtml('To do menu')}</span>
    <button class="td-pick" data-td="${ACTION.pick}" title="Pick a list"><span class="td-pick-icon"></span><span class="td-pick-name"></span><span class="td-pick-sub"></span>${ICONS.chevronDown}</button>
    <span class="files-tools">
      ${WIDTH_HTML}
      ${PINS_HTML}
      <button class="pane-btn" data-td="${ACTION.close}" title="Close (Ctrl+Shift+K)">${ICONS.closeWindow}</button>
    </span>
  </div>
  <div class="td-main"><div class="td-view">
    <div class="td-note" hidden>
      <textarea class="td-note-text" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" placeholder="A note for this list"></textarea>
      <button class="pane-btn td-pin" data-td="${ACTION.pin}" title="Pin the first line to the terminal’s header">${ICONS.pin}</button>
    </div>
    <div class="td-addbar">
      <input class="field td-add" spellcheck="false" autocomplete="off" title="Enter adds the task, Ctrl+Enter opens it to add details. A word typed as #tag or :tag: tags the task">
      <button type="button" class="pane-btn td-search-btn" data-td="${ACTION.searchToggle}" title="Search tasks (Ctrl+F)" aria-label="Search tasks" aria-expanded="false">${ICONS.search}</button>
      <button type="button" class="pane-btn td-search-btn td-filter-btn" data-td="${ACTION.filter}" title="Filter by tag" aria-label="Filter by tag" aria-haspopup="listbox">${ICONS.filter}<span class="td-filter-count" hidden></span></button>
    </div>
    <div class="td-add-tags" hidden></div>
    <div class="td-search" hidden>
      <input class="td-search-text" spellcheck="false" autocomplete="off" placeholder="Search tasks" aria-label="Search tasks">
      <button type="button" class="td-search-clear" data-td="${ACTION.clearSearch}" title="Clear the search" aria-label="Clear the search" hidden>${ICONS.close}</button>
      <button type="button" class="td-scope" data-td="${ACTION.scope}" title="Search every list, not only this one">All lists</button>
    </div>
    <div class="td-new-row" hidden>${ICONS.plus}New task</div>
    <div class="td-list"></div>
  </div>
  <section class="td-page" tabindex="-1" aria-label="Task" hidden></section></div>
  <form class="td-issue" hidden></form>`;
byId(WORKSPACE_ID).append(panel);

const button = byId('todo-button');
find(panel, '.td-icon').innerHTML = /** @type {Element} */ (button.firstElementChild).outerHTML;
const head = find(panel, PANEL_HEAD);
const pickIcon = find(panel, '.td-pick-icon');
const pickName = find(panel, '.td-pick-name');
const pickSub = find(panel, '.td-pick-sub');
const view = find(panel, '.td-view');
const pinsEl = find(panel, PINS);
const noteBox = find(panel, '.td-note');
const noteArea = /** @type {HTMLTextAreaElement} */ (find(panel, '.td-note-text'));
const pinButton = find(panel, '.td-pin');
const addField = /** @type {HTMLInputElement} */ (find(panel, '.td-add'));
const addTagsEl = find(panel, '.td-add-tags');
const filterButton = find(panel, '.td-filter-btn');
const filterCount = find(panel, '.td-filter-count');
const listEl = find(panel, '.td-list');
const pageEl = find(panel, '.td-page');
const issueForm = /** @type {HTMLFormElement} */ (find(panel, '.td-issue'));
const searchField = /** @type {HTMLInputElement} */ (find(panel, '.td-search-text'));
const searchClear = find(panel, '.td-search-clear');
const scopeButton = find(panel, '.td-scope');
const searchBox = find(panel, '.td-search');
const searchButton = find(panel, '.td-search-btn');

/** The list it shows. */
/** @type {ListRef | null} */
let current = null;
/** The tag chips picked, for the list shown. */
/** @type {string[]} */
let picked = [];
/** Whether the caret is in the note's box (it stays until the caret leaves, even emptied), and whether it's hidden though the list has a note. */
let writingNote = false;
let hidingNote = false;
/** The task on the page: opened over the list, or only shown beside it (a narrower window then goes back to the list). */
/** @type {{ id: string, opened: boolean } | null} */
let pageOf = null;
/** The task Ctrl+Enter in the add field made and opened: Escape there takes it back into the field. */
/** @type {string | null} */
let drafted = null;
/** The task (or its sub-item, by line) an issue is being made from, and what the host said about its repository. */
/** @type {{ taskId: string, line?: number, title: string, body: string, requestId: string, repo?: string, labels: string[], ticked: string[], error?: string, busy?: boolean, folder: string | null } | null} */
let issue = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let noteTimer = null;
/** What's searched for, whether the search drops down under its icon (it does while there's a search: putting it away empties
 * it), and the tasks done while the list was shown: they stay where they were until it's shown again. */
let query = '';
let searching = false;
/** @type {Set<string>} */
let settled = new Set();

/** The tasks Ctrl+click selected, by id: the groups' Implement and Delete act on them instead of all that's shown. Only
 * tasks shown stay selected. Ctrl+Shift+click selects from where the selection started to the task clicked. */
const selected = new TaskSelection();
/** The tasks still to make GitHub issues from after the one in the form (Create GitHub issue on many), and how many in all. */
/** @type {{ next: string[], total: number }} */
let issueQueue = { next: [], total: 0 };

const shown = () => listOf(current);

// ---- Drawing ----

/**
 * What gives a tag's chip its colour.
 * @param {string} tag
 */
const chipStyle = tag => `style="--td-hue:${cssColor(tagColor(tag))}"`;

/** @param {string} tag @param {boolean} [on] */
const chip = (tag, on = false) => `<button type="button" class="td-chip${on ? ' on' : ''}" ${chipStyle(tag)} data-td="${ACTION.tag}" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`;

/**
 * A task's status selector: its mark, which opens the statuses to pick from. It spins while an agent is at work on it.
 * @param {TodoTask} task
 * @param {boolean} [named] with the status in words, as on its page
 */
function statusButtonHtml(task, named = false) {
  const status = statusOf(task);
  const working = agentWorking(task);
  const name = working ? `${STATUS_NAME[status]}: ${agentWord(task)} is working on it` : STATUS_NAME[status];
  const fixed = locked(task);
  const title = fixed ? `${name}. ${LOCKED_WHY}` : `${name}. Click to change`;
  return `<button type="button" class="td-status st-${status}${working ? ' working' : ''}" data-td="${ACTION.status}" title="${title}" aria-label="Status: ${name}"${fixed ? ' disabled' : ''}>${working ? WORKING_ICON : STATUS_ICON[status]}${named ? STATUS_NAME[status] : ''}</button>`;
}

/**
 * Starts or stops the spinners of the tasks shown, when an agent starts or stops working (in a terminal, its hooks say
 * so without a change to the task): only the marks that changed are drawn again, so a hover or a field typed in stays.
 */
function showWorking() {
  if (panel.hidden) return;
  for (const row of listEl.querySelectorAll(TASK)) {
    const mark = row.querySelector(`[data-td="${ACTION.status}"]`);
    const task = findTask(/** @type {HTMLElement} */ (row).dataset.task ?? '')?.task;
    if (!mark || !task || mark.classList.contains('working') === agentWorking(task)) continue;
    mark.outerHTML = statusButtonHtml(task);
  }
  page.refresh();
}

/**
 * The line under a task's text: its status while it's worked on or waits, who works on it, its steps, tags and issue.
 * @param {TodoTask} task
 */
function metaHtml(task) {
  const count = stepCount(task, !!teamRunHolding(task));
  const status = statusOf(task);
  const parts = [
    status === TASK_STATUS.progress || status === TASK_STATUS.review ? `<span class="td-st-name st-${status}">${STATUS_NAME[status]}</span>` : '',
    agentHtml(task),
    waitingHtml(task),
    teamRunHtml(task),
    count ? `<span class="td-progress" title="${count.team ? 'Team’s tasks done' : 'Steps done'}">${count.done}/${count.all}</span>` : '',
    ...(task.tags ?? []).map(t => chip(t, picked.includes(t))),
    issueChip(task.issue),
    clipHtml(task),
  ].filter(Boolean);
  return parts.length ? `<div class="td-meta">${parts.join('')}</div>` : '';
}

/**
 * What a task that Implement starts later waits for, with Start now where it waits for a time or was paused, and Don't start.
 * @param {TodoTask} task
 */
function waitingHtml(task) {
  const wait = waitOf(task.id);
  if (!wait) return '';
  const others = wait.others ? `This and the ${wait.others === 1 ? 'one other' : `${wait.others} others`} it waits with` : 'It starts at once';
  const now = wait.held ? `<button type="button" class="td-stop" data-td="${ACTION.startWaiting}" title="${others}">Start now</button>` : '';
  return `<span class="td-agent td-hidden-run td-waits">${ICONS.clock}<span>${escapeHtml(wait.text)}</span>${now}<button type="button" class="td-stop" data-td="${ACTION.dontStart}" title="It stays in the list">Don’t start</button></span>`;
}

/**
 * The team run that holds a task, under its title: it leads to the run's page.
 * @param {TodoTask} task
 */
function teamRunHtml(task) {
  const run = teamRunHolding(task);
  return run ? `<button type="button" class="td-agent td-team-run" data-td="${ACTION.openTeamRun}" data-run="${escapeHtml(run.id)}" title="${LOCKED_WHY}. Click to open the run">${TEAM_ICON}<span>${escapeHtml(run.name)}</span></button>` : '';
}

/** A task's text in its row, with its links. @param {TodoTask} task */
const textHtml = task => (current ? linkedHtml(task.text, { names: (task.files ?? []).map(file => file.name), paths: pathsIn(current, task.text, render) }) : escapeHtml(task.text));

/** Where a task made from a terminal's output came from: it leads there while the terminal is open. @param {TodoTask} task */
function fromHtml({ from }) {
  if (!from) return '';
  const tab = state.tabs.get(from.tab);
  const words = `from ${escapeHtml(tab ? tabTitle(tab) : from.title)}`;
  return tab ? `<button type="button" class="td-agent" data-td="${ACTION.agentTerminal}" data-tab="${escapeHtml(tab.id)}" title="Go to its terminal">${words}</button>` : `<span class="td-hint">${words}</span>`;
}

/**
 * A task's row: its status, its text with the line under it, the buttons that show on hover, and Review's choices. One a
 * team run holds has no buttons and can't be dragged.
 * @param {TodoTask} task
 * @param {string} [elsewhere] the list it's in, when searching every list finds it in another
 */
function rowHtml(task, elsewhere) {
  const fixed = locked(task);
  const there = elsewhere ? ` data-elsewhere title="In ${escapeHtml(elsewhere)}. Click to open it there"` : fixed ? '' : ' draggable="true"';
  const chosen = !elsewhere && selected.has(task.id);
  const beside = !elsewhere && isWide() && task.id === pageOf?.id;
  return `<div class="td-task st-${statusOf(task)}${task.done ? ' done' : ''}${chosen ? ' selected' : beside ? ' current' : ''}${fixed ? ' locked' : ''}" data-task="${escapeHtml(task.id)}" tabindex="0"${chosen ? ' aria-selected="true"' : ''}${there}>
    ${statusButtonHtml(task)}
    <div class="td-body"><div class="td-text">${elsewhere ? escapeHtml(task.text) : textHtml(task)}</div>${elsewhere ? '' : aboutHtml(task)}${elsewhere ? `<div class="td-meta"><span class="td-where">${escapeHtml(elsewhere)}</span></div>` : metaHtml(task)}</div>
    ${elsewhere || fixed ? '' : actsHtml(task, task.issue, false)}
    ${elsewhere ? '' : reviewHtml(task, false)}
    ${elsewhere ? '' : askHtml(task)}
  </div>`;
}

/** The agent on a task, as its command names it (claude, codex). @param {TodoTask} task */
const agentWord = task => (task.plan ? agentKind(task.plan.by).program : AGENT_COMMAND);

/**
 * Who has a task now, in words under its title: the agent working, reviewing or fixing, and who's next (js/todoplan.js). A
 * hidden run has Stop; an agent in a terminal leads to it.
 * @param {TodoTask} task
 */
function agentHtml(task) {
  if (statusOf(task) !== TASK_STATUS.progress) return '';
  const tab = task.terminal ? state.tabs.get(task.terminal) : null;
  const now = task.plan ? stageWords(task.plan, task.stage) : null;
  const stop = task.run ? `<button type="button" class="td-stop" data-td="${ACTION.stopRun}" title="${tab ? 'Stop the review: the task stays with its terminal' : 'Stop it: the task goes back to Open'}">Stop</button>` : '';
  const there = tab ? `<button type="button" class="td-agent" data-td="${ACTION.agentTerminal}" data-tab="${escapeHtml(tab.id)}" title="Go to its terminal">in ${escapeHtml(shellTitle(tab))}</button>` : '';
  if (now) return `<span class="td-agent td-hidden-run td-now">${badgeHtml({ icon: agentKind(now.kind).icon })}<span>${escapeHtml(now.text)}</span>${there}${stop}</span>`;
  if (task.run) return `<span class="td-agent td-hidden-run">${AGENT_COMMAND}, silently${stop}</span>`;
  return tab ? `<button type="button" class="td-agent" data-td="${ACTION.agentTerminal}" data-tab="${escapeHtml(tab.id)}" title="Go to its terminal">${AGENT_COMMAND} in ${escapeHtml(shellTitle(tab))}</button>` : '';
}

/**
 * What its run out of sight asks for, waiting on the user: Deny, Allow all (this and the rest of the run), or Allow.
 * @param {TodoTask} task
 */
function askHtml(task) {
  if (!task.ask || statusOf(task) !== TASK_STATUS.progress) return '';
  return `<div class="td-ask">
    <div class="td-ask-text">${agentWord(task)} ${escapeHtml(task.ask.verb)} <code>${escapeHtml(task.ask.what)}</code></div>
    <span class="td-edit-actions"><button type="button" class="btn small" data-td="${ACTION.deny}" title="It goes on without it">Deny</button><button type="button" class="btn small" data-td="${ACTION.allowAll}" title="This, and anything else it asks for until it finishes">Allow all</button><button type="button" class="btn small primary" data-td="${ACTION.allow}">Allow</button></span>
  </div>`;
}

/**
 * The ways on from Review: back to Open, Review (opens the task's page, to read what the agents said), or on the page Send
 * back (it goes on, with what the user says), Show terminal (where the work was done, while it's open), Git changes (what
 * the work changed), Accept, and where its reviewers didn't agree, one more round of fixing and reviewing.
 * @param {TodoTask} task
 * @param {boolean} onPage
 */
function reviewHtml(task, onPage) {
  if (statusOf(task) !== TASK_STATUS.review) return '';
  const open = !!task.plan && !!task.review && verdictOf(task.review)?.agreed === false;
  const round = open ? `<button type="button" class="btn small" data-td="${ACTION.round}" title="What’s still open goes back to ${escapeHtml(agentKind(task.plan?.by).name)}, and the reviewers look again">One more round</button>` : '';
  const again = current && offersImplement(current) ? `<button type="button" class="btn small" data-td="${PAGE_ACTION.sendBack}" title="Say what’s still wrong, and the agent goes on">Send back</button>` : '';
  const read = onPage ? again : `<button type="button" class="btn small" data-td="${ACTION.openPage}" title="Read what the agent said">Review</button>`;
  const tab = workTerminal(task);
  const terminal = tab ? `<button type="button" class="btn small" data-td="${ACTION.agentTerminal}" data-tab="${escapeHtml(tab.id)}" title="Go to the terminal the work was done in">Show terminal</button>` : '';
  const changes = offersChanges(task) ? `<button type="button" class="btn small" data-td="${ACTION.changes}" title="See what was changed, in the Git window">Git changes</button>` : '';
  return `<div class="td-review"><span class="td-edit-actions"><button type="button" class="btn small" data-td="${ACTION.reopen}">Back to open</button>${read}${terminal}${changes}${round}<button type="button" class="btn small primary" data-td="${ACTION.accept}">Accept</button></span></div>`;
}

/**
 * What a task's agents said, on its page: the reviewers' verdict first, then the work's reply and each review, and
 * the earlier rounds in a line. With nobody reviewing, the reply alone, as before.
 * @param {NonNullable<TodoTask['review']>} review
 */
function saidHtml(review) {
  const verdict = verdictOf(review);
  const work = `<b>${escapeHtml(review.by)}:</b> ${escapeHtml(review.summary.trim())}`;
  if (!verdict) return `<div class="td-result">${work}</div>`;
  const reviews = (review.reviews ?? []).map(r => `<div class="td-said"><div class="td-by">${badgeHtml({ icon: agentKind(r.kind).icon })}<b>${escapeHtml(agentKind(r.kind).name)}</b> reviewed<span class="td-v ${r.agrees ? 'ok' : 'open'}">${r.agrees ? 'Agrees' : r.count ? `${r.count} open` : 'Doesn’t agree'}</span></div><div class="td-result">${escapeHtml(r.text)}</div></div>`).join('');
  const earlier = (review.earlier ?? []).length
    ? `<div class="td-earlier">${(review.earlier ?? []).map(e => `Round ${e.round}: ${e.found ? `${e.found} ${e.found === 1 ? 'finding' : 'findings'}` : 'findings'} went back`).join('. ')}</div>` : '';
  return `<div class="td-verdict ${verdict.agreed ? 'ok' : 'open'}">${verdict.agreed ? STEP_MARK.done : ''}<b>${escapeHtml(verdict.text)}</b><span>${escapeHtml(verdict.more)}</span></div>
    <div class="td-said"><div class="td-by">${review.kind ? badgeHtml({ icon: agentKind(review.kind).icon }) : ''}<b>${escapeHtml(review.by)}</b> did the work</div><div class="td-result">${escapeHtml(review.summary.trim())}</div></div>
    ${reviews}${earlier}`;
}

/**
 * Under a task's text, cut short to fit: its description's first line, or its first step, or what its agent said.
 * @param {TodoTask} task
 */
function aboutHtml(task) {
  const first = notesOf(task).split('\n')[0] || detailLines(task.details).find(line => line.sub)?.text;
  const verdict = task.review ? verdictOf(task.review) : null;
  const said = verdict ? `<b>${escapeHtml(verdict.text)}</b> ${escapeHtml(verdict.more)}`
    : task.review ? `<b>${escapeHtml(task.review.by)}:</b> ${escapeHtml(task.review.summary.trim())}` : '';
  const line = first ? escapeHtml(first) : said.split('\n')[0];
  return line ? `<div class="td-about">${line}</div>` : '';
}

/** @param {{ url: string, number: number } | undefined} issue */
const issueChip = issue => (issue ? `<button type="button" class="td-gh" data-td="${ACTION.openIssue}" data-url="${escapeHtml(issue.url)}" title="Open issue #${issue.number} on GitHub">#${issue.number}</button>` : '');

/** The tick of a step done, and the ring of one to do. */
const STEP_MARK = Object.freeze({
  done: '<svg viewBox="0 0 16 16"><path d="M4 8.5l2.5 2.5 5.5-6"/></svg>',
  open: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="4.5"/></svg>',
});

/**
 * A step on a task's page: its mark, which ticks it, its text, and Implement, Create GitHub issue and Delete for it.
 * @param {TodoTask} task
 * @param {import('./todolist.js').DetailLine} line
 * @param {(text: string) => string} linked its text as HTML, with its links
 */
function stepHtml(task, line, linked) {
  const fixed = notEditable(task);
  const says = fixed || (line.done ? 'Done. Click to undo' : 'Click when it’s done');
  return `<div class="td-step${line.done ? ' done' : ''}" data-sub="${line.at}">
    <button type="button" class="td-step-mark" data-td="${PAGE_ACTION.tick}" role="checkbox" aria-checked="${line.done}" aria-label="${escapeHtml(line.text)}" title="${says}"${fixed ? ' disabled' : ''}>${line.done ? STEP_MARK.done : STEP_MARK.open}</button>
    <span class="td-step-text">${linked(line.text)}${issueChip(line.issue)}</span>${fixed ? '' : actsHtml(task, line.issue, true)}
  </div>`;
}

/**
 * A task's steps: the user's own and the team's tasks under a heading each, when it has both.
 * @param {TodoTask} task
 * @param {(text: string) => string} linked
 */
function stepsHtml(task, linked) {
  const { own, team } = splitSteps(task.details);
  /** @param {string} heading */
  const head = heading => (own.length && team.length ? `<div class="td-steps-head">${heading}</div>` : '');
  /** @param {import('./todolist.js').DetailLine[]} lines */
  const rows = lines => lines.map(line => stepHtml(task, line, linked)).join('');
  return `${head(STEPS_HEADING.own)}${rows(own)}${head(STEPS_HEADING.team)}${rows(team)}`;
}

/**
 * Implement's button: off, saying why, when it can't run here or an agent is already on the task.
 * @param {ListRef} ref
 * @param {TodoTask} task
 */
function implementButton(ref, task) {
  const why = cantImplement(ref) || (implementing(task) ? ALREADY_IMPLEMENTING : '');
  const server = implementPlace(ref)?.server;
  const title = why || `Implement${server ? ` on ${server}` : ''}: ${planWords(planOf(ref))}. Click to choose and start`;
  return `<button type="button" class="pane-btn" data-td="${ACTION.implement}" ${why ? 'disabled' : ''} title="${escapeHtml(title)}">${ICONS.play}</button>`;
}

/** @param {string} action @param {string} title @param {string} icon */
const actHtml = (action, title, icon) => `<button type="button" class="pane-btn" data-td="${action}" title="${title}">${icon}</button>`;

/**
 * Each hover button's look (js/todolist.js taskButtons picks which show).
 * @type {Readonly<Record<string, (task: TodoTask) => string>>}
 */
const TASK_BUTTON_HTML = Object.freeze({
  [TASK_BUTTON.implement]: task => implementButton(/** @type {ListRef} */ (current), task),
  [TASK_BUTTON.edit]: () => actHtml(ACTION.edit, 'Edit', ICONS.rename),
  [TASK_BUTTON.issue]: () => actHtml(ACTION.issue, 'Create GitHub issue', ICONS.issue),
  [TASK_BUTTON.reopen]: () => actHtml(ACTION.reopen, 'Reopen', STATUS_ICON[TASK_STATUS.open]),
  [TASK_BUTTON.remove]: () => actHtml(ACTION.remove, 'Delete', ICONS.trash),
  [TASK_BUTTON.removeStep]: () => actHtml(PAGE_ACTION.removeStep, 'Delete step', ICONS.trash),
});

/**
 * A task's buttons (js/todolist.js taskButtons): Implement when Claude Code is installed or the list's terminal is on an SSH
 * host, and Create GitHub issue when the folder's repository is on GitHub and there's no issue yet.
 * @param {TodoTask} task the task, or the step's
 * @param {{ url: string, number: number } | undefined} issue
 * @param {boolean} isStep
 */
function actsHtml(task, issue, isStep) {
  const folder = folderOfList();
  const buttons = taskButtons({
    done: !!task.done, step: isStep, implement: !!current && offersImplement(current), issue: !issue && !!folder && isOnGitHub(folder),
  });
  return buttons.length ? `<span class="td-acts">${buttons.map(button => TASK_BUTTON_HTML[button](task)).join('')}</span>` : '';
}

/** The tags of the task on the page, each with its ×. @param {TodoTask} task */
function pageTagsHtml(task) {
  const fixed = notEditable(task);
  return (task.tags ?? []).map(tag => `<span class="td-chip" ${chipStyle(tag)} data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}${fixed ? '' : `<button type="button" class="td-chip-drop" data-td="${ACTION.dropTag}" data-tag="${escapeHtml(tag)}" title="Remove" aria-label="Remove ${escapeHtml(tag)}">${ICONS.close}</button>`}</span>`).join('');
}

/**
 * The foot of an open task's page: Implement, and what goes with it.
 * @param {TodoTask} task
 */
function footHtml(task) {
  if (!current || !offersImplement(current) || statusOf(task) !== TASK_STATUS.open || locked(task)) return '';
  const count = task.files?.length ?? 0;
  const says = !count ? '' : implementPlace(current)?.server ? 'Files stay on this computer' : `${filesWord(count)} ${count === 1 ? 'goes' : 'go'} with it`;
  const why = cantImplement(current);
  return `<span class="td-hint">${says}</span><button type="button" class="btn small primary" data-td="${ACTION.implement}" ${why ? 'disabled' : ''} title="${escapeHtml(why || `${planWords(planOf(current))}. Click to choose and start`)}">${IMPLEMENT_LABEL}</button>`;
}

/** Every list there is with the tasks the search finds in it, those with none left out. */
function allListsFound() {
  return state.workspaces.flatMap(ws => [workspaceList(ws), ...tabsOf(ws).filter(t => !t.virtual).map(terminalList)])
    .flatMap(ref => listOf(ref) ?? [])
    .map(list => ({ ...list, tasks: list.tasks.filter(task => taskMatches(task, query)) }))
    .filter(list => list.tasks.length);
}

/**
 * What a search finds in the other lists, under each list's name, when it's searching every list.
 * @param {TodoList} list the one shown
 */
function elsewhereHtml(list) {
  if (!query || !state.todo.searchAll) return '';
  const others = allListsFound().filter(other => !sameList(other.ref, list.ref));
  return others.map(other => `<div class="td-group">${escapeHtml(other.name)}<span class="td-fold-count">${other.tasks.length}</span></div>${other.tasks.map(t => rowHtml(t, other.name)).join('')}`).join('');
}

/**
 * A list's tasks in their own order, whatever their status. Done ones are in Done at the end, folded, except those done
 * while it's shown. A search shows what it finds, done or not, and in the other lists too when it's searching every list.
 * @param {TodoList} list
 */
function listHtml(list) {
  const tasks = withTags(list.tasks, picked);
  if (query) {
    const hits = tasks.filter(task => taskMatches(task, query));
    const here = hits.length ? hits.map(t => rowHtml(t)).join('') : `<p class="td-empty">Nothing found${state.todo.searchAll ? '' : ' in this list'}.</p>`;
    return `${here}${elsewhereHtml(list)}`;
  }
  const { main, done } = inPlace(tasks, settled);
  const empty = !list.tasks.length ? `<p class="td-empty">${list.note ? 'No tasks. Right-click the note to turn its lines into tasks.' : 'Nothing here yet.'}</p>` : '';
  const showActive = !state.todo.hideActive;
  // Active counts those not done; one done while the list is shown stays in it, ticked, until it's shown again.
  const activeActs = `${current && offersImplement(current) ? implementAllHtml(current) : ''}${clearHtml(false)}`;
  const active = main.length ? foldHtml('Active', main.filter(task => !task.done).length, showActive, ACTION.foldActive, activeActs) : '';
  const fold = done.length ? foldHtml(STATUS_NAME[TASK_STATUS.done], done.length, !!state.todo.showDone, ACTION.fold, clearHtml(true)) : '';
  return `${empty}${active}${showActive ? main.map(t => rowHtml(t)).join('') : ''}${fold}${state.todo.showDone ? done.map(t => rowHtml(t)).join('') : ''}`;
}

/**
 * A group's header (Active, Done): its fold, how many it has, and its buttons at the end on hover.
 * @param {string} name @param {number} count @param {boolean} open @param {string} fold @param {string} acts
 */
function foldHtml(name, count, open, fold, acts) {
  return `<div class="td-fold-row">
    <button class="td-fold" data-td="${fold}" aria-expanded="${open}">${open ? ICONS.chevronDown : ICONS.chevronRight}${name}<span class="td-fold-count">${count}</span></button>
    ${acts}
  </div>`;
}

/**
 * A group's Delete button: Active's takes the tasks selected in it, or else all it shows; Done's always all it shows.
 * @param {boolean} done Done's, or Active's
 */
function clearHtml(done) {
  const mine = clearsSelected(done, selected.size);
  const count = clearable(done, mine).length;
  const label = clearLabel(done, mine, count);
  return `<button type="button" class="pane-btn td-fold-clear" data-td="${done ? ACTION.clearDone : ACTION.clearActive}" title="${label}" aria-label="${label}"${count ? '' : ' disabled'}>${ICONS.trash}</button>`;
}

/**
 * Active's Implement button: an agent on each open task selected, or else on each open task it shows. Off, saying why, when
 * it can't run here or there's none.
 * @param {ListRef} ref
 */
function implementAllHtml(ref) {
  const why = cantImplement(ref);
  const count = toImplement().length;
  const which = selected.size ? 'selected' : 'shown';
  const title = why || (count ? `Implement the ${count === 1 ? 'open task' : `${count} open tasks`} ${which}` : `No open task ${which} to implement`);
  return `<button type="button" class="pane-btn td-fold-clear" data-td="${ACTION.implementAll}" ${why || !count ? 'disabled' : ''} title="${escapeHtml(title)}" aria-label="Implement all">${ICONS.play}</button>`;
}

/** @typedef {import('./todo.js').TodoList} TodoList */

/** The note's box as tall as its text, up to a limit. */
function fitNote() {
  noteArea.style.height = 'auto';
  noteArea.style.height = `${Math.min(noteArea.scrollHeight, NOTE_MAX_ROWS * NOTE_LINE_PX + NOTE_PADDING_PX)}px`;
}

/** @param {TodoList} list */
function renderNote(list) {
  noteBox.hidden = hidingNote || (!list.note && !writingNote);
  pinButton.setAttribute('aria-pressed', String(list.pinned));
  // The text being typed stays as it is: a save comes back here.
  if (noteArea.ownerDocument.activeElement !== noteArea) noteArea.value = list.note;
  if (!noteBox.hidden) fitNote();
}

/**
 * What the picker's button says: the list, with its icon, and the workspace a terminal or host is in.
 * @param {TodoList} list
 */
function showPick(list) {
  const tab = list.ref.kind === LIST_KIND.terminal ? state.tabs.get(list.ref.id) : null;
  const ws = list.ref.kind === LIST_KIND.workspace ? wsById(list.ref.id) : null;
  pickName.textContent = list.name;
  pickSub.textContent = tab ? wsById(tab.wsId)?.name ?? '' : '';
  pickIcon.innerHTML = ws ? dotHtml(ws.color) : tab ? tabBadgeHtml(tab) : '';
}

/** @param {string} color */

/** Whether a task's page shows beside the list: only in a window of its own or on a workspace's page, wide enough for both. */
const isWide = () => (dock.isDetached() || isToolWide(TOOL.todo)) && panel.clientWidth >= WIDE_PX;

/**
 * The page over the list or beside it, or no page: the task on it can have gone from the list.
 * @param {TodoList | null} list
 */
function renderPage(list) {
  const wide = isWide();
  const task = list?.tasks.find(t => t.id === pageOf?.id) ?? null;
  if (!task) pageOf = null;
  const over = !wide && !!pageOf?.opened;
  panel.classList.toggle(WIDE, wide);
  pageEl.classList.toggle(PAGE_STATE.beside, wide);
  view.hidden = !!issue || over;
  pageEl.hidden = !!issue || !(wide || over);
  page.show(list?.ref ?? null, task);
}

/** Draws the list shown; the first list in front when what it was on has gone. */
function render() {
  if (!shown()) {
    current = listInFront();
    picked = [];
  }
  const list = shown();
  const folder = folderOfList();
  if (folder) checkRepo(folder);
  issueForm.hidden = !issue;
  renderPage(list);
  if (!list) {
    pickName.textContent = '';
    pickSub.textContent = '';
    pickIcon.innerHTML = '';
    listEl.innerHTML = '';
    selected.clear();
    return;
  }
  showPick(list);
  addField.placeholder = `Add a task to ${list.name}`;
  renderNote(list);
  showPins();
  const tags = tagsIn(list.tasks);
  picked = picked.filter(t => tags.some(([tag]) => tag === t));
  keepSelectedShown(list);
  showFilter();
  listEl.innerHTML = listHtml(list);
  showSearch();
  find(panel, `[data-td="${ACTION.pick}"]`).title = `Pick a list. This one has ${openCount(list.tasks)} open`;
  if (issue) renderIssue(list);
}

/** The search as it is: dropped down or not, its clear button while there's something in it, and whether it's searching every list. */
function showSearch() {
  if (searchField.value !== query && searchField.ownerDocument.activeElement !== searchField) searchField.value = query;
  searchBox.hidden = !searching;
  searchButton.classList.toggle('open', searching);
  searchButton.setAttribute('aria-expanded', String(searching));
  searchClear.hidden = !query;
  scopeButton.setAttribute('aria-pressed', String(!!state.todo.searchAll));
}

/** @param {string} text */
function search(text) {
  query = text.trim();
  render();
}

/** The search drops down under its icon, with the caret in it. */
function openSearch() {
  if (view.hidden && pageOf) leavePage();
  searching = true;
  showSearch();
  searchField.focus();
  searchField.select();
}

/**
 * The search goes back into its icon, emptied, so no list is ever narrowed by a search out of sight.
 * @param {boolean} [refocus] the caret goes to the icon
 */
function closeSearch(refocus) {
  searching = false;
  searchField.value = '';
  if (refocus) searchButton.focus();
  // Nothing was searched for: the list is as it was, and isn't drawn again under a click on it.
  if (query) search('');
  else showSearch();
}

// ---- Filtering by tag ----

/** A tag, or Clear filter, in the filter's list. */
const FILTER_ROW = '.tp-row';
/** The filter's list of tags while it's open. */
/** @type {HTMLElement | null} */
let filterPopover = null;

/** The filter's icon as it is: marked, with how many tags are picked, while it narrows the list. */
function showFilter() {
  filterButton.classList.toggle('on', picked.length > 0);
  filterCount.hidden = !picked.length;
  filterCount.textContent = String(picked.length);
  filterButton.title = picked.length ? `Showing tasks tagged ${picked.join(', ')}. Click to change` : 'Filter by tag';
  if (filterPopover && isOpen(filterPopover)) drawFilter(filterPopover);
}

/**
 * The filter's list: Clear filter on top while some tags are picked, then the tags of this list's open tasks, ticked
 * when picked, with how many tasks have each.
 * @param {HTMLElement} popover
 */
function drawFilter(popover) {
  const body = find(popover, TAG_LIST);
  const tags = tagsIn(shown()?.tasks ?? []);
  const rows = tags.map(([tag, count]) => `<button type="button" class="tp-row" data-tag="${escapeHtml(tag)}" role="option" aria-selected="${picked.includes(tag)}">
      <span class="check${picked.includes(tag) ? ' on' : ''}"><svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.5 2.5 4.5-5.5"/></svg></span>
      <span class="td-chip" ${chipStyle(tag)}>${escapeHtml(tag)}</span><span class="tp-count">${count}</span>
    </button>`);
  const clear = picked.length ? `<button type="button" class="tp-row" data-clear><span class="menu-icon">${ICONS.close}</span>Clear filter</button>${rows.length ? '<div class="tp-sep"></div>' : ''}` : '';
  body.innerHTML = clear + rows.join('') || '<div class="tp-empty">No open task in this list has a tag</div>';
}

/**
 * Picks a tag to show only the tasks that have it, or drops it; no tag at all shows every task again.
 * @param {string | undefined} tag
 */
function filterBy(tag) {
  if (tag === undefined) picked = [];
  else picked = picked.includes(tag) ? picked.filter(t => t !== tag) : [...picked, tag];
  render();
}

/**
 * The filter's tags, under its icon (clicked again, it closes). Arrow keys move, Enter or Space ticks.
 * @param {HTMLElement} at
 */
function openFilter(at) {
  if (filterPopover && isOpen(filterPopover)) return void closePopover(filterPopover);
  const popover = at.ownerDocument.createElement('div');
  popover.className = 'popover tag-picker td-filter';
  popover.hidden = true;
  popover.innerHTML = '<div class="tp-list" role="listbox" aria-label="Filter by tag"></div>';
  const body = find(popover, TAG_LIST);
  body.addEventListener('click', e => {
    const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-tag], [data-clear]'));
    if (!row) return;
    const tag = row.dataset.tag;
    filterBy(tag);
    const again = tag === undefined ? null : body.querySelector(`[data-tag="${CSS.escape(tag)}"]`);
    /** @type {HTMLElement | null} */ (again ?? body.querySelector(FILTER_ROW))?.focus();
  });
  body.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const rows = /** @type {HTMLElement[]} */ ([...body.querySelectorAll(FILTER_ROW)]);
    const now = rows.indexOf(/** @type {HTMLElement} */ (targetOf(e)));
    const next = now < 0 ? 0 : (now + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
    rows[next]?.focus();
  });
  filterPopover = popover;
  drawFilter(popover);
  openPopover(popover, at, { dynamic: true, refocus: () => filterButton.focus(), onClose: () => { filterPopover = null; } });
  /** @type {HTMLElement | null} */ (body.querySelector(FILTER_ROW))?.focus();
}

/** The title bar button's tooltip says how many tasks are open where you're working; the button shows no count. */
function showCount() {
  const count = openInFront();
  button.title = `To do (Ctrl+Shift+K)${count ? `: ${count} open` : ''}`;
}

// ---- Opening and closing ----

/** @param {{ quiet?: boolean, here?: boolean }} [options] */
function show({ quiet = false, here = false } = {}) {
  takeOut(TOOL.todo);
  settled = new Set();
  const reopens = dock.reopensWindowed(here);
  dock.setOpen(true);
  render();
  if (reopens) return dock.reopenWindow();
  if (!quiet) focusPanel();
}

/** The caret to the add field, or the keys to the page that's over it. */
const focusPanel = () => (view.hidden && pageOf ? page.focus() : addField.focus());

addPanel({ el: panel, focusFirst: focusPanel });

/** Its handle in a window of its own on Linux: its title, dragged back into the main window (js/panes.js). */
const HANDLE = '.files-title';
/** Its title and the arrow after it: a click there opens its menu. */
const TITLE_MENU = '.title-menu';
const titleMenu = find(panel, TITLE_MENU);

const dock = dockPanel({
  panel, head, key: WINDOW_KEY, name: NAME, icon: /** @type {Element} */ (button.firstElementChild).outerHTML, handle: HANDLE,
  dockVar: TODO_DOCK, inside: NOTEPAD_DOCK, beside: NOTEPAD_DOCK, stored: () => state.todo, button, showCount, show, render, focus: () => revealFocus.focus(),
  resized: () => {
    if (isWide() !== panel.classList.contains(WIDE)) render();
    else showPins(); // Detach goes from the menu in a window of its own
    page.fit();
  },
  tool: TOOL.todo, sent: () => ({ kind: TOOL.todo }),
});

/** The list To do was on before a workspace showed its own. @type {ListRef | null} */
let listBefore = null;

// In a workspace it's that workspace's list (js/workspacetools.js).
registerTool(TOOL.todo, {
  label: NAME,
  icon: /** @type {Element} */ (button.firstElementChild).outerHTML,
  name: () => NAME,
  listed: ws => ({ name: ws.name, what: '' }),
  count: ws => openCount(ws.tasks),
  lend(place, ws) {
    listBefore = current ?? state.todo.list ?? null;
    switchList(workspaceList(ws));
    dock.lend(place);
    render();
  },
  giveBack() {
    if (listBefore) switchList(listBefore);
    dock.giveBack();
    if (!panel.hidden) render();
  },
  resized: () => render(),
  focus: () => revealFocus.focus(),
  isOut: () => dock.isDetached(),
  putAway: () => dock.putAway(),
  openOut(ws, _, at, place) {
    switchList(workspaceList(ws));
    show({ quiet: true, here: true });
    return dock.detach(at, place);
  },
  scrollers: () => [listEl, pageEl],
});
registerWindow(WINDOW.todo, {
  label: NAME, icon: /** @type {Element} */ (button.firstElementChild).outerHTML, count: openInFront, isOpen: () => !!state.todo.open,
  open: () => {
    takeOut(TOOL.todo);
    toListInFront();
    dock.showOwn();
  },
  close: () => dock.closeOwn(),
});
wireWidth(head, TOOL.todo);

const page = new TaskPage(pageEl, {
  status: task => statusButtonHtml(task, true),
  who: task => [agentHtml(task), teamRunHtml(task), fromHtml(task), issueChip(task.issue)].join(''),
  tags: pageTagsHtml,
  outcome: task => `${askHtml(task)}${task.review ? saidHtml(task.review) : ''}`,
  choices: task => reviewHtml(task, true),
  steps: stepsHtml,
  foot: footHtml,
  notEditable,
  save: (change, id) => {
    const found = findTask(id);
    if (found && !locked(found.task)) updateTask(found.ref, id, change);
  },
  sendBack: (task, said) => {
    const why = !current ? 'This list is gone' : locked(task) ? LOCKED_WHY : sendTaskBack(current, task, said);
    if (why) showToast({ text: `Not sent back. ${why}`, state: TOAST.failed });
    return !why;
  },
  isNew: () => drafted !== null && page.id === drafted,
  undraft: () => undraft(),
  leave: () => leavePage(),
  actions: { remove: ACTION.remove, more: ACTION.more, pickTags: ACTION.pickTags },
});

/**
 * Shows a list.
 * @param {ListRef} ref
 */
function openList(ref) {
  if (showHere(TOOL.todo, ws => sameList(ref, workspaceList(ws)))) return;
  takeOut(TOOL.todo);
  switchList(ref);
  if (panel.hidden) show();
  else {
    render();
    if (dock.isDetached()) dock.toFront();
  }
}

/** Makes a list the one shown, without drawing it. @param {ListRef} ref */
function switchList(ref) {
  saveNoteNow();
  if (!current || !sameList(current, ref)) {
    picked = [];
    writingNote = false;
    hidingNote = false;
    pageOf = null;
    drafted = null;
    endIssues();
    settled = new Set();
    selected.clear();
  }
  current = ref;
  state.todo.list = ref;
  persist();
}

/** "Follow selected sources": drawn in place, so the terminal just selected keeps the keys. */
const follower = sourceFollower({
  enabled: () => !!state.todo.followSources && !panel.hidden && !lentTool(TOOL.todo),
  source: sourceInFront,
  front: listInFront,
  show: ref => {
    if (current && sameList(current, ref)) return;
    switchList(ref);
    render();
  },
});

/**
 * Picks out a task of the list shown, as the only one selected, and scrolls to it: the issue form, the search, the tag
 * filter or a folded Active or Done that hid it gives way.
 * @param {string} id
 */
function revealTask(id) {
  const task = shown()?.tasks.find(t => t.id === id);
  if (!task) return;
  const steps = revealSteps(task, { query, picked, settled, showDone: !!state.todo.showDone, hideActive: !!state.todo.hideActive, issueOpen: !!issue });
  if (steps.closeIssue) endIssues();
  if (steps.clearTags) picked = [];
  if (steps.openActive) state.todo.hideActive = false;
  if (steps.openDone) state.todo.showDone = true;
  if (steps.openActive || steps.openDone) persist();
  selected.only(id);
  pageOf = isWide() ? { id, opened: false } : null;
  if (steps.clearSearch) closeSearch();
  else render();
  revealFocus.reveal(id, panel.classList.contains(DOCK_AWAY));
}

/**
 * Scrolls to a task's row and focuses it.
 * @param {string} id
 */
function focusRow(id) {
  const row = /** @type {HTMLElement | null} */ (listEl.querySelector(`[data-task="${CSS.escape(id)}"]`));
  row?.scrollIntoView({ block: 'center' });
  row?.focus({ preventScroll: true });
}

const revealFocus = new RevealFocus(focusRow, () => focusPanel());

/** About to open, it goes to the list in front. */
function toListInFront() {
  const front = panel.hidden ? listInFront() : null;
  if (front) current = front;
}

/** To do on or off (its button, its keys, the palette): opened, it's on the list in front. */
export function toggleTodo() {
  toListInFront();
  dock.toggle();
}

/** Shows To do as it was left (main.js, once the saved state is in). */
export function initTodo() {
  moveHostTasks();
  if (!lentTool(TOOL.todo)) current = state.todo.list ?? null;
  dock.restorePlace();
  void initTaskFiles();
  showCount();
  // A workspace that shows its own already has it, unless it was in a window of its own.
  if (state.todo.open && (state.todo.detached || !lentTool(TOOL.todo))) show({ quiet: true });
}

// ---- The note ----

function saveNoteNow() {
  if (noteTimer === null) return;
  clearTimeout(noteTimer);
  noteTimer = null;
  const list = shown();
  if (list) writeNote(list, noteArea.value);
}

/** @param {TodoList} list @param {string} text */
function writeNote(list, text) {
  setNote(list.ref.kind, noteTarget(list.ref), text.trim(), list.pinned);
}

/** Turns the selected lines of the note, or all of it, into tasks, and takes them out of the note. */
function noteToTasks() {
  const list = shown();
  if (!list) return;
  const { tasks, rest } = splitNote(noteArea.value, noteArea.selectionStart, noteArea.selectionEnd);
  if (!tasks.length) return void showToast({ text: 'No text to turn into tasks here', state: TOAST.failed });
  if (noteTimer !== null) clearTimeout(noteTimer);
  noteTimer = null;
  noteArea.value = rest;
  writeNote(list, rest);
  addTasks(list.ref, tasks);
  showToast({ text: `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} added`, state: TOAST.done });
}

/** @param {MouseEvent} e */
function noteMenu(e) {
  const selected = noteArea.selectionStart !== noteArea.selectionEnd;
  textBoxMenu(e, noteArea, NAME, [
    {
      label: selected ? 'Turn selection into tasks' : 'Turn note into tasks', icon: ICONS.todo, disabled: !noteArea.value.trim(),
      title: 'Each list line is a task; a paragraph is one task with details; a heading tags what’s under it. The lines leave the note.',
      action: noteToTasks,
    },
  ]);
}

// ---- Picking a list ----

/** The workspaces in the tree, each with its terminals. */
function treeGroups() {
  return state.workspaces.map(ws => ({
    list: /** @type {TodoList} */ (listOf(workspaceList(ws))), color: ws.color,
    terms: tabsOf(ws).filter(t => !t.virtual).map(t => ({ list: /** @type {TodoList} */ (listOf(terminalList(t))), badge: tabBadgeHtml(t) })),
  }));
}

/** Workspaces folded or opened by hand; the others start open only when they hold the list shown or are in front. */
/** @type {Map<string, boolean>} */
const foldedByHand = new Map();

/** @param {import('./todolist.js').TreeGroup} group */
function isOpenInTree(group) {
  const hand = foldedByHand.get(group.list.ref.id);
  if (hand !== undefined) return hand;
  const shownNow = current;
  const holdsShown = !!shownNow && (sameList(group.list.ref, shownNow) || group.terms.some(t => sameList(t.list.ref, shownNow)));
  return holdsShown || group.list.ref.id === state.activeId;
}

/** @param {import('./todolist.js').TreeRow} row @param {number} at */
function treeRowHtml(row, at) {
  const { ref, name, note, tasks } = row.list;
  const icon = row.depth === 0 ? dotHtml(row.color ?? '') : row.badge ?? '';
  const on = current && sameList(ref, current) ? ' on' : '';
  const empty = note || openCount(tasks) || row.depth === 0 ? '' : ' dim';
  const fold = row.foldable ? `<span class="td-fold-mark" data-fold="${escapeHtml(ref.id)}">${row.open ? ICONS.chevronDown : ICONS.chevronRight}</span>` : row.depth === 0 ? '<span class="td-fold-mark"></span>' : '';
  return `<button class="td-tree-row depth${row.depth}${on}${empty}" data-row="${at}" role="option" aria-selected="${!!on}">${fold}${icon}<span class="td-tree-name">${escapeHtml(name)}</span>${row.count ? `<span class="tp-count">${row.count}</span>` : ''}</button>`;
}

/**
 * The picker while it's open: its search box and list, the rows shown and the one Enter opens.
 * @typedef {{ input: HTMLInputElement, body: HTMLElement, rows: import('./todolist.js').TreeRow[], active: number }} TreeView
 */

/** @param {TreeView} tree */
function markTree(tree) {
  for (const [i, row] of [...tree.body.children].entries()) row.classList.toggle('active', i === tree.active);
  tree.body.children[tree.active]?.scrollIntoView({ block: 'nearest' });
}

/** @param {TreeView} tree */
function drawTree(tree) {
  tree.rows = treeRows(treeGroups(), {
    query: tree.input.value, only: !!state.todo.onlyWithTasks, isOpen: isOpenInTree, isCurrent: list => !!current && sameList(list.ref, current),
  });
  // Typing, Enter opens the first list that was itself found, not one only shown as the way to it.
  const query = tree.input.value.trim().toLowerCase();
  tree.active = tree.rows.findIndex(r => (query ? found(r.list, query) : !!current && sameList(r.list.ref, current)));
  tree.body.innerHTML = tree.rows.map(treeRowHtml).join('') || '<div class="tp-empty">Nothing found</div>';
  markTree(tree);
}

/**
 * @param {TreeView} tree
 * @param {number} at
 */
function chooseRow(tree, at) {
  const row = tree.rows[at];
  if (!row) return;
  closeAll();
  openList(row.list.ref);
}

/** @param {TreeView} tree */
function wireTree(tree) {
  const { input, body } = tree;
  input.addEventListener('input', () => drawTree(tree));
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') chooseRow(tree, tree.active < 0 ? 0 : tree.active);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && tree.rows.length) {
      tree.active = (tree.active + (e.key === 'ArrowDown' ? 1 : tree.rows.length - 1)) % tree.rows.length;
      markTree(tree);
    } else return;
    e.preventDefault();
  });
  body.addEventListener('mousedown', e => e.preventDefault());
  body.addEventListener('click', e => {
    const fold = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-fold]'));
    if (fold) {
      const group = treeGroups().find(g => g.list.ref.id === fold.dataset.fold);
      if (group) foldedByHand.set(group.list.ref.id, !isOpenInTree(group));
      return drawTree(tree);
    }
    const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-row]'));
    if (row) chooseRow(tree, Number(row.dataset.row));
  });
}

/**
 * The picker: a search box over a tree shaped like the sidebar. Arrow keys and Enter work from the search box.
 * @param {HTMLElement} at
 */
function openTree(at) {
  const picker = at.ownerDocument.createElement('div');
  picker.className = 'popover td-tree';
  picker.hidden = true;
  picker.innerHTML = `<input class="field" placeholder="Find a list or task" spellcheck="false" aria-label="Find a list or task"><div class="tp-list" role="listbox"></div><label class="td-only"><input type="checkbox" ${state.todo.onlyWithTasks ? 'checked' : ''}> Only with tasks</label>`;
  /** @type {TreeView} */
  const tree = { input: /** @type {HTMLInputElement} */ (find(picker, 'input')), body: find(picker, TAG_LIST), rows: [], active: -1 };
  wireTree(tree);
  find(picker, '.td-only input').addEventListener('change', e => {
    state.todo.onlyWithTasks = /** @type {HTMLInputElement} */ (e.target).checked;
    persist();
    drawTree(tree);
    tree.input.focus();
  });
  drawTree(tree);
  openPopover(picker, at, { dynamic: true, refocus: () => addField.focus() });
  tree.input.focus();
}


/** @param {HTMLElement} at */
function pickList(at) {
  openTree(at);
}

// ---- A task ----

/** @param {string} id */
const taskById = id => shown()?.tasks.find(t => t.id === id) ?? null;

/**
 * Opens a task's page: over the list, or beside it in a wide window of its own. A done task isn't opened: it goes back
 * to Active first.
 * @param {string} id
 * @param {{ title?: boolean, details?: boolean }} [caret] where the caret goes; the page itself when neither is said
 */
function openPage(id, { title = false, details = false } = {}) {
  const task = taskById(id);
  if (!task || task.done) return;
  pageOf = { id, opened: true };
  render();
  if (details) page.type();
  else page.focus(title);
}

/** Back to the list, on the task's row. */
function leavePage() {
  const id = page.id;
  page.flush();
  drafted = null;
  // Beside the list the page stays where it is.
  if (!isWide()) pageOf = null;
  render();
  if (id) focusTask(id);
}

/** The tags of the task on the page. */
const pageTags = () => (page.id && taskById(page.id)?.tags) || [];

/** Puts a tag on the task on the page, or takes it off. @param {string} tag */
function togglePageTag(tag) {
  const task = page.id ? taskById(page.id) : null;
  if (!current || !task || notEditable(task)) return;
  const tags = pageTags().includes(tag) ? pageTags().filter(t => t !== tag) : [...pageTags(), tag];
  updateTask(current, task.id, { tags: tags.length ? tags : undefined });
}

/**
 * The tag picker while it's open: the colour a new tag gets, and the existing tag whose colours show.
 * @typedef {{ color: string, recolor: string | null }} TagPick
 */

/**
 * The list a task's tags are picked from: To do's tags, ticked when the task has them, each with its colour, and a new
 * one from what's typed.
 * @param {string} query
 * @param {TagPick} pick
 */
function tagRowsHtml(query, pick) {
  const known = todoTags().map(([tag, count]) => /** @type {[string, number]} */ ([tag, count]));
  for (const tag of pageTags()) if (!known.some(([name]) => name === tag)) known.push([tag, 0]);
  const rows = known.filter(([tag]) => tag.includes(query)).map(([tag, count]) => `
    <button class="tp-row" data-tag="${escapeHtml(tag)}" role="option" aria-selected="${pageTags().includes(tag)}">
      <span class="check${pageTags().includes(tag) ? ' on' : ''}"><svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.5 2.5 4.5-5.5"/></svg></span>
      <span class="td-chip" ${chipStyle(tag)}>${escapeHtml(tag)}</span><span class="tp-count">${count || ''}</span>
      <span class="td-tag-color" data-recolor="${escapeHtml(tag)}" style="background:${cssColor(tagColor(tag))}" title="Change the colour"></span>
    </button>${pick.recolor === tag ? swatchesHtml(tagColor(tag)) : ''}`);
  if (query && !known.some(([tag]) => tag === query)) {
    rows.push(`<button class="tp-row tp-create" data-tag="${escapeHtml(query)}" data-new><span class="menu-icon">${ICONS.plus}</span>Create<span class="td-chip" style="--td-hue:${cssColor(pick.color)}">${escapeHtml(query)}</span></button>${swatchesHtml(pick.color)}`);
  }
  return rows.join('') || '<div class="tp-empty">Type a name to create a tag</div>';
}

/**
 * Picks a colour: the existing tag's whose colours show, everywhere it's shown now, else the new tag's.
 * @param {TagPick} pick
 * @param {string} color
 */
function pickColor(pick, color) {
  if (!pick.recolor) {
    pick.color = color;
    return;
  }
  setTagColor(pick.recolor, color);
  for (const chipEl of /** @type {NodeListOf<HTMLElement>} */ (panel.querySelectorAll('.td-chip'))) {
    if (chipEl.dataset.tag === pick.recolor) chipEl.style.setProperty('--td-hue', color);
  }
}

/**
 * The list's clicks (a tag, its colour, Create, a swatch) and the colour field.
 * @param {HTMLElement} list
 * @param {TagPick} pick
 * @param {{ draw: () => void, choose: (tag: string, isNew: boolean) => void, focus: () => void }} handlers
 */
function wireTagList(list, pick, { draw, choose, focus }) {
  // The focus stays in the search field while tags are ticked; the colour field needs it.
  list.addEventListener('mousedown', e => {
    if (/** @type {HTMLInputElement} */ (e.target).type !== COLOR_INPUT) e.preventDefault();
  });
  list.addEventListener('click', e => {
    const swatch = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-color]'));
    const recolor = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-recolor]'));
    const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-tag]'));
    if (swatch) pickColor(pick, /** @type {string} */ (swatch.dataset.color));
    else if (recolor) pick.recolor = pick.recolor === recolor.dataset.recolor ? null : recolor.dataset.recolor ?? null;
    else if (row) return choose(/** @type {string} */ (row.dataset.tag), 'new' in row.dataset);
    else return;
    draw();
  });
  // While the colour picker is open the chips follow it; choosing draws the swatches again.
  list.addEventListener('input', e => {
    const box = /** @type {HTMLInputElement} */ (e.target);
    if (box.type !== COLOR_INPUT) return;
    pickColor(pick, box.value);
    list.querySelector('.tp-create .td-chip')?.setAttribute('style', `--td-hue:${cssColor(box.value)}`);
  });
  list.addEventListener('change', e => {
    if (/** @type {HTMLInputElement} */ (e.target).type !== COLOR_INPUT) return;
    draw();
    focus();
  });
}

/**
 * A tag was renamed or deleted: the picked tags follow.
 * @param {string} tag
 * @param {string | null} to null when it's deleted
 */
function retagged(tag, to) {
  picked = retag(picked, tag, to);
}

/**
 * The picker of a task's tags, under its Tag button: tick existing tags, or type a new name and press Enter.
 * @param {HTMLElement} at
 */
function pickTags(at) {
  const doc = at.ownerDocument;
  const picker = doc.createElement('div');
  picker.className = 'popover tag-picker';
  picker.hidden = true;
  picker.innerHTML = `<input class="field" placeholder="Find or create a tag" spellcheck="false" aria-label="Tag"><div class="tp-list" role="listbox"></div>`;
  const input = /** @type {HTMLInputElement} */ (find(picker, 'input'));
  const list = find(picker, TAG_LIST);
  const query = () => tagOfHeading(input.value.replace(/^#/, ''));
  /** @type {TagPick} */
  const pick = { color: nextTagColor(), recolor: null };
  const draw = () => { list.innerHTML = tagRowsHtml(query(), pick); };
  /** @param {string} tag @param {boolean} isNew */
  const choose = (tag, isNew) => {
    if (isNew) {
      setTagColor(tag, pick.color);
      pick.color = nextTagColor();
    }
    togglePageTag(tag);
    input.value = '';
    draw();
  };
  // Typing leaves a tag's colours: a swatch then is for the tag being typed.
  input.addEventListener('input', () => {
    pick.recolor = null;
    draw();
  });
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !query()) return;
    e.preventDefault();
    choose(query(), !todoTags().some(([tag]) => tag === query()) && !pageTags().includes(query()));
  });
  wireTagList(list, pick, { draw, choose, focus: () => input.focus() });
  draw();
  openPopover(picker, at, { dynamic: true, refocus: () => at.focus() });
  input.focus();
}

/** @param {TodoTask} task */
function issueItems(task) {
  if (!task.issue) {
    const folder = folderOfList();
    return folder && isOnGitHub(folder) ? [{ label: 'Create GitHub issue', icon: ICONS.issue, action: () => beginIssue(task) }] : [];
  }
  const { url, number } = task.issue;
  return [
    { label: `Open issue #${number} on GitHub`, icon: ICONS.link, action: () => send(PAGE.openUrl, { url }) },
    { label: 'Copy the link', icon: ICONS.copy, action: () => copyOut(url, NAME) },
    { label: 'Unlink the issue', icon: ICONS.close, title: 'The issue itself stays on GitHub', action: () => void (!locked(task) && updateTask(/** @type {ListRef} */ (current), task.id, { issue: undefined })) },
  ];
}

/**
 * Where tasks can move: the other lists of the workspace, and the other workspaces.
 * @param {TodoTask[]} tasks
 */
function moveItems(tasks) {
  const from = /** @type {ListRef} */ (current);
  return listItems(to => {
    moveTasks(from, tasks.filter(task => !locked(task)).map(task => task.id), to);
  }, from);
}

/** A task as Copy puts it on the clipboard: its text, then its details. @param {TodoTask} task */
const taskCopy = task => (task.details ? `${task.text}\n${task.details}` : task.text);

/**
 * Implement in a task's right-click menu: the window its own Implement button opens, on all of them. Greyed out when it can't
 * run here or none of them is open.
 * @param {TodoTask[]} tasks
 * @returns {import('./popups.js').MenuItem[]}
 */
function implementItems(tasks) {
  if (!current || !offersImplement(current)) return [];
  const one = tasks.length === 1;
  const busy = one ? implementing(tasks[0]) : !tasks.some(task => statusOf(task) === TASK_STATUS.open);
  const why = cantImplement(current) || (busy ? (one ? ALREADY_IMPLEMENTING : NO_OPEN_SELECTED) : '');
  return [{ label: IMPLEMENT_LABEL, hint: one ? '' : String(tasks.length), icon: ICONS.play, disabled: !!why, title: why || undefined, action: () => void openImplement(tasks) }];
}

/**
 * Create GitHub issue for many tasks: the form for each of those with no issue yet, one after the other.
 * @param {TodoTask[]} tasks
 * @returns {import('./popups.js').MenuItem[]}
 */
function manyIssueItems(tasks) {
  const folder = folderOfList();
  if (!folder || !isOnGitHub(folder)) return [];
  const fresh = tasks.filter(task => !task.issue);
  return [{ label: 'Create GitHub issue', icon: ICONS.issue, hint: fresh.length ? String(fresh.length) : '', disabled: !fresh.length, action: () => beginIssues(fresh) }];
}

/**
 * A task's right-click menu, or its page's More button's. On one of the tasks selected, it acts on all of them; on its page
 * only on it.
 * @param {TodoTask} task
 * @param {import('./popups.js').Anchor} at
 * @param {boolean} [alone]
 */
function taskMenu(task, at, alone) {
  if (locked(task)) return lockedMenu(task, at);
  showMenu(taskMenuEntries(task, alone), at);
}

/** Whether a task is in the Done group: one done while the list is shown stays in Active, ticked. @param {TodoTask} task */
const inDone = task => !!task.done && !settled.has(task.id);

/** Done tasks back to Active. @param {TodoTask[]} tasks */
const reopenTasks = tasks => tasks.forEach(task => changeStatus(task, TASK_STATUS.open));

/** Deletes these tasks, with Undo. @param {TodoTask[]} tasks */
function deleteTasks(tasks) {
  if (tasks.length === 1) return deleteTask(tasks[0]);
  if (current) dropTasks(current, tasks, `Deleted ${tasksWord(tasks.length)}`);
}

/**
 * What a task's menu offers (not a task a team run holds).
 * @param {TodoTask} task
 * @param {boolean} [alone] only this task, whatever is selected
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function taskMenuEntries(task, alone = false) {
  const tasks = (alone ? [task] : menuTargets(selectedTasks(), task)).filter(t => !locked(t));
  if (inDone(task)) return doneMenuEntries(tasks.filter(inDone), { reopen: reopenTasks, remove: deleteTasks }, STATUS_ICON[TASK_STATUS.open]);
  const many = tasks.length > 1;
  return [
    ...(many || task.done ? [] : [{ label: 'Edit', icon: ICONS.rename, action: () => openPage(task.id, { title: true }) }]),
    ...implementItems(tasks),
    ...taskStartItems(tasks.filter(t => !t.done), workspaceOfOwner(current?.id)),
    { label: 'Move to', icon: ICONS.move, hint: many ? String(tasks.length) : '', submenu: () => moveItems(tasks) },
    { label: COPY_LABEL, icon: ICONS.copy, hint: many ? String(tasks.length) : '', action: () => copyOut(tasks.map(taskCopy).join('\n\n'), NAME) },
    // The id a prompt's {{todo=id}} names a task by (snippetvalues.js).
    ...(many ? [] : [{ label: 'Copy task id', icon: ICONS.copy, title: `For a prompt's {{todo=${task.id}}}`, action: () => copyOut(task.id, 'Task id') }]),
    SEPARATOR,
    ...(many ? manyIssueItems(tasks) : issueItems(task)),
    SEPARATOR,
    many ? { label: 'Delete', icon: ICONS.trash, hint: String(tasks.length), action: deleteSelected } : { label: 'Delete', icon: ICONS.trash, action: () => deleteTask(task) },
    SEPARATOR,
    ...clearItems(),
  ];
}

/**
 * The menu of a task a team run holds: its run, and Copy; nothing that changes it.
 * @param {TodoTask} task
 * @param {import('./popups.js').Anchor} at
 */
function lockedMenu(task, at) {
  const run = teamRunHolding(task);
  showMenu([
    ...(run ? [{ label: 'Open team run', icon: TEAM_ICON, title: LOCKED_WHY, action: () => emit(EVENTS.openRun, run.id) }] : []),
    { label: COPY_LABEL, icon: ICONS.copy, action: () => copyOut(taskCopy(task), NAME) },
    ...(task.issue ? [{ label: `Open issue #${task.issue.number} on GitHub`, icon: ICONS.link, action: () => send(PAGE.openUrl, { url: task.issue?.url }) }] : []),
  ], at);
}

// ---- A GitHub issue from a task ----

/** The folder of the list shown. */
const folderOfList = () => folderOf(/** @type {ListRef} */ (current));

/**
 * Starts the form that makes an issue from a task or one of its sub-items.
 * @param {TodoTask} task
 * @param {import('./todolist.js').DetailLine} [sub]
 */
function beginIssue(task, sub) {
  if (locked(task)) return;
  const folder = folderOfList();
  issue = {
    taskId: task.id, line: sub?.at, title: sub?.text ?? task.text, body: sub ? `Part of: ${task.text}` : issueBody(task),
    requestId: newId('i'), labels: [], ticked: [], folder, error: folder ? undefined : 'This list has no folder on this computer, so there’s no repository to use.',
  };
  render();
  if (folder) send(PAGE.todoIssueInfo, { requestId: issue.requestId, folder });
}

/**
 * Starts the form for each of these tasks in turn: the next opens once the issue before it is created; Cancel ends them all.
 * @param {TodoTask[]} tasks
 */
function beginIssues(tasks) {
  const free = tasks.filter(task => !locked(task));
  const [first, ...rest] = free;
  if (!first) return;
  issueQueue = { next: rest.map(task => task.id), total: free.length };
  beginIssue(first);
}

/** The next task's issue form, after one was created; false when there's none left. */
function nextIssue() {
  while (issueQueue.next.length) {
    const task = taskById(/** @type {string} */ (issueQueue.next.shift()));
    if (task && !task.issue && !locked(task)) {
      beginIssue(task);
      return true;
    }
  }
  return false;
}

/** No issue form, and none waiting after it. */
function endIssues() {
  issue = null;
  issueQueue = { next: [], total: 0 };
}

/** The form's heading: which of many it is, when there are many. */
function issueHeading() {
  const { next, total } = issueQueue;
  return total > 1 ? `Create a GitHub issue, ${total - next.length} of ${total}` : 'Create a GitHub issue';
}

/**
 * The statuses to pick from for a task, the one it has marked.
 * @param {TodoTask} task
 * @param {HTMLElement} at
 */
function statusMenu(task, at) {
  showMenu(Object.values(TASK_STATUS).map(status => ({
    label: STATUS_NAME[status], icon: STATUS_ICON[status], picked: status === statusOf(task), pickHint: '✓',
    action: () => changeStatus(task, status),
  })), at);
}

/**
 * Review's Accept: the task goes to Done at once, saying so, with Undo back to Review.
 * @param {TodoTask} task
 */
function acceptTask(task) {
  const ref = current;
  if (!ref || locked(task)) return;
  setStatus(ref, task.id, TASK_STATUS.done, { review: task.review });
  // Undo comes later: a team run may have taken the task by then.
  sayDone(task, () => void (listOf(ref) && !locked(task) && setStatus(ref, task.id, TASK_STATUS.review, { review: task.review, terminal: task.terminal, workedIn: task.workedIn })));
}

/**
 * A status picked. A task done here stays where it is until the list is shown again, and one taken off In progress while it
 * runs out of sight has its run stopped.
 * @param {TodoTask} task
 * @param {string} status
 */
function changeStatus(task, status) {
  if (!current || locked(task)) return;
  if (status === TASK_STATUS.done) settled.add(task.id);
  if (status !== TASK_STATUS.progress && task.run) stopRun(task);
  setStatus(current, task.id, status, { review: task.review, terminal: task.terminal, run: task.run });
}

/**
 * Implement on tasks of the list shown, or on a step of one: its window (js/implementwindow.js) sets it up and starts it. Once
 * several are started, they're no longer selected.
 * @param {TodoTask[]} tasks
 * @param {import('./todolist.js').DetailLine} [step]
 */
async function openImplement(tasks, step) {
  if (!current || !tasks.length || tasks.some(locked)) return;
  if (!await openImplementTasks(current, tasks, step) || tasks.length < 2) return;
  selected.clear();
  render();
}

/**
 * One more round for a task in Review whose reviewers didn't agree.
 * @param {TodoTask} task
 */
function moreRounds(task) {
  if (current && !locked(task) && !anotherRound(current, task)) showToast({ text: `It can’t go another round here. ${cantImplement(current)}`, state: TOAST.failed });
}

/** What Implement, and a task dropped on an agent's terminal, do. @returns {import('./popups.js').MenuItem[]} */
const implementWithItems = () => [
  { with: IMPLEMENT_WITH.window, label: 'Implement window', title: 'Implement, and dropping a task on an agent’s terminal, open the Implement window' },
  { with: IMPLEMENT_WITH.prompt, label: 'Prompt only', title: 'Implement starts at once with the list’s plan. A task dropped on an agent’s terminal is sent to that agent' },
].map(({ with: way, label, title }) => ({
  label, title, picked: implementsByPrompt() === (way === IMPLEMENT_WITH.prompt),
  action: () => {
    state.todo.implementWith = way;
    persist();
  },
}));

/**
 * To do's menu, under its title: the note, its settings (each ticked while it's on), the tags and its own window.
 * @returns {import('./popups.js').MenuEntry[]}
 */
function menuEntries() {
  const list = shown();
  return [
    ...(list?.note ? [{ id: 'note', label: 'Show note', icon: ICONS.note, checked: !noteBox.hidden, action: toggleNote }] : []),
    {
      id: 'followSources', label: 'Follow selected sources', checked: !!state.todo.followSources,
      title: 'To do switches to the list of the terminal or workspace you select',
      action: () => {
        state.todo.followSources = !state.todo.followSources;
        persist();
        follower.now();
        showPins();
      },
    },
    {
      id: 'alwaysNotify', label: 'Always notify', checked: !!state.todo.alwaysNotify,
      title: 'When a task waits for review, needs you or its Silent run fails: a desktop notification, and the phones, even while you’re at the PC',
      action: () => {
        state.todo.alwaysNotify = !state.todo.alwaysNotify;
        persist();
        showPins();
      },
    },
    { id: 'implementWith', label: 'Implement with', submenu: implementWithItems },
    {
      id: 'allowAll', label: 'Allow all in Silent runs', checked: !!state.todo.allowAll,
      title: 'Claude Code working silently gets whatever it asks for, without waiting for Allow',
      action: () => {
        state.todo.allowAll = !state.todo.allowAll;
        persist();
        showPins();
        if (state.todo.allowAll) allowWaiting();
      },
    },
    SEPARATOR,
    { id: 'manageTags', label: 'Manage tags', icon: ICONS.tag, action: (at = titleMenu) => openTagManager(at, retagged) },
    ...placeEntries(TOOL.todo, () => ({ kind: TOOL.todo })),
    // In a window of its own, Return in its title bar docks it again.
    ...(panel.ownerDocument === document && !lentTool(TOOL.todo) ? [{ id: DETACH_ENTRY, label: DETACH_LABEL, icon: ICONS.detach, action: () => dock.detach() }] : []),
  ];
}

wireTitleMenu(head, TITLE_MENU, at => showMenu(withPins(PIN_PLACE.todo, menuEntries()), at));
wirePins(pinsEl, PIN_PLACE.todo, menuEntries);
/** The buttons pinned from its menu (js/titlepins.js). */
const showPins = () => drawPins(PIN_PLACE.todo, pinsEl, menuEntries);
on(EVENTS.titlePins, (/** @type {Tab | undefined} */ tab) => { if (!tab) showPins(); });

/**
 * Deletes a task, with Undo. One running out of sight is stopped first.
 * @param {TodoTask} task
 */
function deleteTask(task) {
  const ref = current;
  const list = shown();
  if (!ref || !list || locked(task)) return;
  const at = list.tasks.findIndex(t => t.id === task.id);
  if (task.run) stopRun(task);
  removeTask(ref, task.id);
  // One that was running comes back Open: its run is gone.
  const back = task.run ? { ...task, run: undefined, status: undefined } : task;
  showToast({
    text: `Deleted “${task.text}”`, state: TOAST.done,
    action: { label: UNDO, run: () => void (listOf(ref) && reorderTasks(ref, tasks => void tasks.splice(Math.max(0, at), 0, back))) },
  });
}

/**
 * This list's tasks as they're shown: only those with the picked tags, and only what the search finds.
 * @param {TodoList} list
 */
const visibleTasks = list => withTags(list.tasks, picked).filter(task => !query || taskMatches(task, query));

/**
 * Drops from the selection what isn't shown any more (filtered out, searched away, deleted, another list).
 * @param {TodoList} list
 */
function keepSelectedShown(list) {
  if (!selected.size) return;
  const ids = new Set(visibleTasks(list).map(task => task.id));
  for (const id of selected) if (!ids.has(id)) selected.delete(id);
}

/** The tasks selected, in the list's order. */
function selectedTasks() {
  const list = shown();
  return list && selected.size ? visibleTasks(list).filter(task => selected.has(task.id)) : [];
}

/**
 * This list's active tasks (open, in progress, in review) or its done ones: those selected, or with none selected, all those
 * shown.
 * @param {boolean} done
 * @param {boolean} [mine] only those selected
 */
function clearable(done, mine = selected.size > 0) {
  const list = shown();
  if (!list) return [];
  return (mine ? selectedTasks() : visibleTasks(list)).filter(task => !!task.done === done && !locked(task));
}

/** The open tasks Implement all can start on: those selected, or with none selected, all those shown. */
const toImplement = () => clearable(false).filter(task => statusOf(task) === TASK_STATUS.open);

/**
 * Clear active tasks and Clear done tasks, for the list's right-click menus: greyed out when there's none. With tasks
 * selected, they delete the selected ones.
 * @returns {import('./popups.js').MenuItem[]}
 */
function clearItems() {
  const narrowed = picked.length > 0 || !!query;
  /** @param {boolean} done @param {string} label */
  const item = (done, label) => {
    const count = clearable(done).length;
    return {
      label, icon: ICONS.trash, hint: count ? String(count) : '', disabled: !count,
      title: `Deletes this list’s ${done ? 'done' : 'open, in progress and in review'} tasks${selected.size ? ' that are selected' : narrowed ? ' that are shown' : ''}, with Undo`,
      action: () => void clearTasks(done),
    };
  };
  return selected.size
    ? [item(false, 'Delete selected active tasks'), item(true, 'Delete selected done tasks')]
    : [item(false, 'Clear active tasks'), item(true, 'Clear done tasks')];
}

/**
 * Selects a task, or takes it out of the selection (Ctrl+click).
 * @param {string} id
 */
function toggleSelected(id) {
  selected.toggle(id);
  render();
  focusTask(id);
}

/**
 * Selects this task alone (a plain click), and shows its page beside the list where there's one. Drawn again only when that
 * changes something.
 * @param {string} id
 */
function selectOnly(id) {
  const shows = isWide() && pageOf?.id !== id;
  if (shows) pageOf = { id, opened: false };
  if (!selected.only(id) && !shows) return;
  render();
  focusTask(id);
}

/** Whether a drag picked out text, which drawing the list again on its click would lose. */
const pickedText = () => !(panel.ownerDocument.getSelection()?.isCollapsed ?? true);

/**
 * Selects every task shown from where the selection started to this one (Ctrl+Shift+click), on top of those already
 * selected. With nothing started, from the first task shown.
 * @param {string} id
 */
function selectRange(id) {
  const shownIds = [...listEl.querySelectorAll(TASK)].filter(row => !row.matches(ELSEWHERE)).map(row => /** @type {HTMLElement} */ (row).dataset.task ?? '');
  selected.extendTo(shownIds, id);
  render();
  focusTask(id);
}

/** @param {string} id */
const focusTask = id => /** @type {HTMLElement | null} */ (listEl.querySelector(`[data-task="${CSS.escape(id)}"]`))?.focus();

/** Nothing selected any more. Whether there was something. */
function clearSelection() {
  const had = selected.size > 0;
  selected.clear(); // where it started goes too, even with nothing in it
  if (had) render();
  return had;
}

/** Deletes every task selected, active and done, with Undo (the Delete key on one of them). */
function deleteSelected() {
  const tasks = selectedTasks();
  if (current && tasks.length) dropTasks(current, tasks, `Deleted ${tasksWord(tasks.length)}`);
}

/**
 * Which active tasks to clear, always asked first: when some are in progress, the user says whether to keep those (the rest
 * go) or clear them all. Null when cancelled.
 * @param {TodoTask[]} tasks
 * @param {boolean} mine the selected ones, not all those shown
 * @returns {Promise<TodoTask[] | null>}
 */
async function activeToClear(tasks, mine) {
  const busy = tasks.filter(task => statusOf(task) === TASK_STATUS.progress);
  if (!tasks.length) return tasks;
  if (!busy.length) return await confirmClear(tasks, mine) ? tasks : null;
  const others = tasks.length - busy.length;
  const one = busy.length === 1;
  const working = busy.some(task => task.run || agentWorking(task));
  const answer = await choiceDialog({
    title: one ? 'A task is in progress' : `${busy.length} tasks are in progress`,
    body: `${one ? `“${busy[0].text}” is` : 'They are'} in progress${working ? `, and an agent is working on ${one ? 'it' : 'some'}` : ''}. `
      + (others ? `Keep ${one ? 'it' : 'them'} and clear the other ${others === 1 ? 'task' : `${others} tasks`}, or clear all ${tasks.length}?` : `Clear ${one ? 'it' : 'them'} too?`)
      + (busy.some(task => task.run) ? ' A silent run is stopped.' : ''),
    keep: others ? `Keep ${one ? 'it' : 'them'}` : undefined,
    danger: others ? 'Clear all' : CLEAR_WORD.shown,
  });
  if (answer === CHOICE.keep) return tasks.filter(task => !busy.includes(task));
  return answer === CHOICE.danger ? tasks : null;
}

/**
 * Asks before active tasks with none in progress are cleared.
 * @param {TodoTask[]} tasks
 * @param {boolean} mine
 */
function confirmClear(tasks, mine) {
  const one = tasks.length === 1;
  const what = `${one ? 'the' : tasks.length} ${mine ? 'selected ' : ''}active ${one ? 'task' : 'tasks'}`;
  const word = mine ? CLEAR_WORD.mine : CLEAR_WORD.shown;
  return confirmDialog({
    title: `${word} ${what}?`,
    body: `${one ? `“${tasks[0].text}” is` : 'They are'} deleted from this list. Undo in the notice brings ${one ? 'it' : 'them'} back.`,
    confirm: word,
  });
}

/**
 * Deletes this list's active tasks, or its done ones (those selected, or else those shown), with Undo. Those running out of
 * sight are stopped first. Clearing active ones always asks first (activeToClear).
 * @param {boolean} done
 * @param {boolean} [mine] only those selected
 */
async function clearTasks(done, mine = selected.size > 0) {
  const ref = current;
  if (!ref || !shown()) return;
  const chosen = done ? clearable(done, mine) : await activeToClear(clearable(done, mine), mine);
  if (chosen?.length) dropTasks(ref, chosen, `${mine ? 'Deleted' : 'Cleared'} ${chosen.length} ${mine ? 'selected ' : ''}${done ? 'done' : 'active'} ${chosen.length === 1 ? 'task' : 'tasks'}`);
}

/**
 * Deletes tasks from a list, with Undo that puts them back where they were. Those running out of sight are stopped first.
 * @param {ListRef} ref
 * @param {TodoTask[]} chosen
 * @param {string} text the toast's
 */
function dropTasks(ref, chosen, text) {
  // The list as it is now: it can change while a question is up.
  const list = listOf(ref);
  if (!list) return;
  // A team run's tasks stay, whatever was picked (js/todolock.js).
  const gone = new Set(chosen.filter(task => !locked(task)).map(task => task.id));
  if (!gone.size) return;
  for (const id of gone) selected.delete(id);
  // Each with where it was, to put it back there; one that was running comes back Open: its run is gone.
  const kept = list.tasks.flatMap((task, at) => (gone.has(task.id) ? [{ at, task: task.run ? { ...task, run: undefined, status: undefined } : task }] : []));
  for (const task of list.tasks) if (gone.has(task.id) && task.run) stopRun(task);
  reorderTasks(ref, tasks => void tasks.splice(0, tasks.length, ...tasks.filter(task => !gone.has(task.id))));
  showToast({
    text, state: TOAST.done,
    action: {
      label: UNDO,
      run: () => void (listOf(ref) && reorderTasks(ref, tasks => {
        for (const { at, task } of kept) if (!tasks.some(t => t.id === task.id)) tasks.splice(Math.min(at, tasks.length), 0, task);
      })),
    },
  });
}

/** @param {TodoList} list */
function renderIssue(list) {
  const task = list.tasks.find(t => t.id === issue?.taskId);
  if (!task || !issue) {
    endIssues();
    return void render();
  }
  const ready = !!issue.repo && !issue.busy;
  issueForm.innerHTML = `
    <h3>${issueHeading()}</h3>
    <p class="td-issue-repo">${issue.repo ? escapeHtml(issue.repo) : issue.error ? '' : 'Finding the repository'}</p>
    ${issue.error ? `<p class="td-issue-error">${escapeHtml(issue.error)}</p>` : ''}
    <input class="field td-issue-title" value="${escapeHtml(issue.title)}" spellcheck="false" autocomplete="off" aria-label="Title">
    <textarea class="field td-issue-body" rows="8" spellcheck="false" placeholder="Body" aria-label="Body">${escapeHtml(issue.body)}</textarea>
    ${issue.labels.length ? `<div class="td-labels">${issue.labels.map(l => `<button type="button" class="td-label${issue?.ticked.includes(l) ? ' on' : ''}" data-td="${ACTION.label}" data-label="${escapeHtml(l)}" aria-pressed="${issue?.ticked.includes(l)}">${escapeHtml(l)}</button>`).join('')}</div>` : ''}
    <span class="td-edit-actions"><button type="button" class="btn small" data-td="${ACTION.backToList}">Cancel</button><button type="button" class="btn small primary" data-td="${ACTION.create}" ${ready ? '' : 'disabled'}>${issue.busy ? 'Creating' : 'Create issue'}</button></span>`;
}

function createIssue() {
  if (!issue?.repo || issue.busy || !issue.folder) return;
  // A team run can take the task while its form is up.
  const task = taskById(issue.taskId);
  if (task && locked(task)) {
    issue = { ...issue, error: LOCKED_WHY };
    return redrawIssue();
  }
  const title = /** @type {HTMLInputElement} */ (find(issueForm, ISSUE_TITLE)).value.trim();
  if (!title) return;
  const body = /** @type {HTMLTextAreaElement} */ (find(issueForm, ISSUE_BODY)).value;
  issue = { ...issue, busy: true, error: undefined };
  send(PAGE.todoIssueCreate, { requestId: issue.requestId, folder: issue.folder, title, body, labels: issue.ticked });
  redrawIssue();
}

/** Draws the form again, keeping what was typed: the fields start from the task's text. */
function redrawIssue() {
  const title = /** @type {HTMLInputElement | null} */ (issueForm.querySelector(ISSUE_TITLE))?.value;
  const body = /** @type {HTMLTextAreaElement | null} */ (issueForm.querySelector(ISSUE_BODY))?.value;
  render();
  const newTitle = /** @type {HTMLInputElement | null} */ (issueForm.querySelector(ISSUE_TITLE));
  const newBody = /** @type {HTMLTextAreaElement | null} */ (issueForm.querySelector(ISSUE_BODY));
  if (newTitle && title !== undefined) newTitle.value = title;
  if (newBody && body !== undefined) newBody.value = body;
}

/** @param {string} label */
function toggleLabel(label) {
  if (!issue) return;
  issue = { ...issue, ticked: issue.ticked.includes(label) ? issue.ticked.filter(l => l !== label) : [...issue.ticked, label] };
  redrawIssue();
}

onHost(HOST.todoIssueInfo, m => {
  if (m.requestId !== issue?.requestId) return;
  const task = taskById(issue.taskId);
  issue = { ...issue, repo: m.repo ?? undefined, labels: m.labels ?? [], ticked: labelsForTags(m.labels ?? [], task?.tags ?? []), error: m.error ?? undefined };
  redrawIssue();
});

onHost(HOST.todoIssueCreated, m => {
  if (m.requestId !== issue?.requestId) return;
  if (m.error || !m.url || !m.number) {
    issue = { ...issue, busy: false, error: m.error ?? 'GitHub didn’t say where the issue is.' };
    return redrawIssue();
  }
  const { taskId, line, repo } = issue;
  issue = null;
  const made = taskById(taskId);
  const kept = !!made && keepIssue(/** @type {ListRef} */ (current), made, line, { repo: repo ?? '', number: m.number, url: m.url });
  // A team run took the task while the issue was being made: the issue stays on GitHub, unlinked.
  const unlinked = !!made && !kept;
  showToast({ text: `Issue #${m.number} created in ${repo}${unlinked ? `, not linked: ${LOCKED_WHY.toLowerCase()}` : ''}`, state: TOAST.done });
  if (!nextIssue()) endIssues();
});

// ---- Wiring ----

/**
 * The task a control is on: its row's.
 * @param {HTMLElement} control
 */
function taskOfControl(control) {
  const row = /** @type {HTMLElement | null} */ (control.closest('[data-task]'));
  return row ? taskById(/** @type {string} */ (row.dataset.task)) : null;
}

/**
 * The step a control is on, on a task's page.
 * @param {HTMLElement} control
 * @param {TodoTask} task
 */
function stepOf(control, task) {
  const step = /** @type {HTMLElement | null} */ (control.closest('[data-sub]'));
  return step ? detailLines(task.details).find(line => line.at === Number(step.dataset.sub)) : undefined;
}

/**
 * What a control on a task does: in its row, on its page, or on one of its steps.
 * @type {Readonly<Record<string, (control: HTMLElement, task: TodoTask) => void>>}
 */
const ON_TASK = Object.freeze({
  [ACTION.edit]: (_control, task) => openPage(task.id, { title: true }),
  [ACTION.remove]: (_control, task) => deleteTask(task),
  [ACTION.implement]: (control, task) => void (!implementing(task) && openImplement([task], stepOf(control, task))),
  [ACTION.round]: (_control, task) => moreRounds(task),
  [ACTION.issue]: (control, task) => beginIssue(task, stepOf(control, task)),
  [ACTION.status]: (control, task) => statusMenu(task, control),
  [ACTION.accept]: (_control, task) => acceptTask(task),
  [ACTION.reopen]: (_control, task) => changeStatus(task, TASK_STATUS.open),
  [ACTION.changes]: (_control, task) => showChanges(task),
  [ACTION.stopRun]: (_control, task) => stopRun(task),
  [ACTION.startWaiting]: (_control, task) => startWaiting(task.id),
  [ACTION.dontStart]: (_control, task) => dontStart(task.id),
  [ACTION.allow]: (_control, task) => answerAsk(task, ASK.allow),
  [ACTION.allowAll]: (_control, task) => answerAsk(task, ASK.all),
  [ACTION.deny]: (_control, task) => answerAsk(task, ASK.deny),
  [ACTION.more]: (control, task) => taskMenu(task, control, true),
  [ACTION.openPage]: (_control, task) => openPage(task.id),
  [PAGE_ACTION.attach]: control => pickFiles(control),
  [PAGE_ACTION.tick]: (control, task) => tickStep(task, stepOf(control, task)),
  [PAGE_ACTION.removeStep]: (control, task) => deleteStep(task, stepOf(control, task)),
  [PAGE_ACTION.sendBack]: () => page.beginReply(),
  [PAGE_ACTION.cancelBack]: () => page.cancelReply(),
  [PAGE_ACTION.sendNow]: () => void page.sendNow(),
  [PAGE_ACTION.save]: () => page.save(),
  [FILE_ACTION.open]: (control, task) => openAttached(task.id, control.dataset.name ?? '', control.ownerDocument),
  [FILE_ACTION.remove]: control => page.remove(control.dataset.name ?? ''),
});

/**
 * Ticks a step, or unticks it.
 * @param {TodoTask} task
 * @param {import('./todolist.js').DetailLine} [step]
 */
function tickStep(task, step) {
  if (current && step) updateTask(current, task.id, { details: tickSub(task.details ?? '', step.at, !step.done) });
}

/**
 * Deletes a step, with Undo. What was changed in the description meanwhile stays.
 * @param {TodoTask} task
 * @param {import('./todolist.js').DetailLine} [step]
 */
function deleteStep(task, step) {
  const ref = current;
  if (!ref || !step?.sub) return;
  const before = task.details ?? '';
  updateTask(ref, task.id, { details: withoutStep(before, step.at) });
  const putBack = () => {
    // Undo comes later: the task may have moved to another list, or a team run taken it.
    const now = findTask(task.id);
    if (now && !locked(now.task)) updateTask(now.ref, task.id, { details: withStep(now.task.details, before, step.at) });
  };
  toastHere({ text: `Deleted “${step.text}”`, state: TOAST.done, action: { label: UNDO, run: putBack } });
}

/**
 * Attach: the system's dialog for the files to attach. On Windows the page's own, whose files the host knows the paths of.
 * @param {HTMLElement} control
 */
function pickFiles(control) {
  if (!window.chrome?.webview) return void page.attach({ pick: true });
  const input = control.ownerDocument.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.addEventListener('change', () => { if (input.files?.length) void page.attach({ dropped: [...input.files] }); });
  input.click();
}

/**
 * Opens a link clicked in a task: one of its files, a web address or a path.
 * @param {HTMLElement} link
 */
function openLink(link) {
  const on = /** @type {HTMLElement | null} */ (link.closest('[data-task]'));
  if (link.dataset.link === LINK.file) openAttached(on?.dataset.task ?? '', link.dataset.to ?? '', link.ownerDocument);
  else if (current) openTaskLink(current, link);
}

/** Shows or hides the note's box. */
function toggleNote() {
  hidingNote = !noteBox.hidden;
  render();
  if (!hidingNote) noteArea.focus();
}

/** @param {HTMLElement} control */
function goToAgent(control) {
  const tab = state.tabs.get(/** @type {string} */ (control.dataset.tab));
  if (tab) focusTab(tab);
}

/** @param {HTMLElement} control */
function act(control) {
  const onTask = ON_TASK[control.dataset.td ?? ''];
  // What's typed on the page counts in what's done with the task.
  page.flush();
  if (!onTask) return panelAct(control);
  const task = taskOfControl(control);
  if (task && !refused(control.dataset.td ?? '', task)) onTask(control, task);
  return undefined;
}

/**
 * The search: every list, or this one; or emptied.
 * @param {HTMLElement} control
 */
function searchAct(control) {
  if (control.dataset.td === ACTION.searchToggle) return searching ? closeSearch() : openSearch();
  if (control.dataset.td === ACTION.scope) {
    state.todo.searchAll = !state.todo.searchAll;
    persist();
  } else searchField.value = '';
  search(searchField.value);
  searchField.focus();
}

/**
 * What the panel's own controls do: its header, the note, Done, tags, the way back from a page and the issue form.
 * @param {HTMLElement} control
 */
function panelAct(control) {
  switch (control.dataset.td) {
    case ACTION.pick: return pickList(control);
    case ACTION.pin: {
      const list = shown();
      if (list) setNote(list.ref.kind, noteTarget(list.ref), noteArea.value.trim(), !list.pinned);
      return render();
    }
    case ACTION.close: return dock.hide();
    case ACTION.fold:
      state.todo.showDone = !state.todo.showDone;
      persist();
      return render();
    case ACTION.foldActive:
      state.todo.hideActive = !state.todo.hideActive;
      persist();
      return render();
    case ACTION.clearDone: return void clearTasks(true, clearsSelected(true, selected.size));
    case ACTION.clearActive: return void clearTasks(false, clearsSelected(false, selected.size));
    case ACTION.implementAll: return void openImplement(clearable(false));
    case ACTION.scope:
    case ACTION.searchToggle:
    case ACTION.clearSearch: return searchAct(control);
    case ACTION.agentTerminal: return goToAgent(control);
    case ACTION.openTeamRun: return emit(EVENTS.openRun, control.dataset.run);
    case ACTION.openIssue: return send(PAGE.openUrl, { url: control.dataset.url });
    case ACTION.filter: return openFilter(control);
    case ACTION.tag: return filterBy(/** @type {string} */ (control.dataset.tag));
    case PAGE_ACTION.back: return leavePage();
    case ACTION.pickTags: return pickTags(control);
    case ACTION.dropTag: return togglePageTag(/** @type {string} */ (control.dataset.tag));
    case ACTION.dropAddTag: return dropAddTag(/** @type {string} */ (control.dataset.tag));
    default: return issueAct(control);
  }
}

/** @param {HTMLElement} control */
function issueAct(control) {
  switch (control.dataset.td) {
    case ACTION.label: return toggleLabel(/** @type {string} */ (control.dataset.label));
    case ACTION.create: return createIssue();
    case ACTION.backToList:
      endIssues();
      return render();
    default: return undefined;
  }
}

panel.addEventListener('click', e => {
  // A task a search found in another list opens there.
  const away = /** @type {HTMLElement | null} */ (targetOf(e).closest(ELSEWHERE));
  const found = away && findTask(/** @type {string} */ (away.dataset.task));
  if (found) return openList(found.ref);
  const link = /** @type {HTMLElement | null} */ (targetOf(e).closest(LINK_SELECTOR));
  if (link) return openLink(link);
  // A click on a task selects it alone, so Ctrl+click (Cmd+click on a Mac) and Ctrl+Shift+click go on from it: Ctrl+click
  // adds a task or takes it out, with Shift too every task from where the selection started to it goes in. A click on
  // the list's empty space ends the selection.
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(TASK));
  if (row && !targetOf(e).closest(ROW_CONTROL)) {
    const id = /** @type {string} */ (row.dataset.task);
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      return e.shiftKey ? selectRange(id) : toggleSelected(id);
    }
    return pickedText() ? undefined : selectOnly(id);
  }
  if (targetOf(e) === listEl && clearSelection()) return undefined;
  const control = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-td]'));
  if (control) act(control);
  return undefined;
});

/** Whether a double click began on a control: its first click can redraw the row, so the second lands on what's under it. */
let startedOnControl = false;
listEl.addEventListener('mousedown', e => {
  if (e.detail === 1) startedOnControl = !!targetOf(e).closest(ROW_CONTROL);
});

listEl.addEventListener('dblclick', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(TASK));
  if (row && !row.matches(ELSEWHERE) && !startedOnControl && !targetOf(e).closest(ROW_CONTROL)) openPage(/** @type {string} */ (row.dataset.task));
});

listEl.addEventListener('contextmenu', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(TASK));
  const task = row && taskById(/** @type {string} */ (row.dataset.task));
  // Off a task (the list's empty space, or Done): clearing the list's active or done tasks.
  if (!task) {
    if (row || !shown()) return;
    e.preventDefault();
    return void showMenu(clearItems(), { x: e.clientX, y: e.clientY });
  }
  e.preventDefault();
  taskMenu(task, { x: e.clientX, y: e.clientY });
});

/** The task being dragged to another place in its list. */
/** @type {string | null} */
let dragged = null;
listEl.addEventListener('dragstart', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(TASK));
  dragged = row?.dataset.task ?? null;
  if (dragged && e.dataTransfer) {
    e.dataTransfer.effectAllowed = MOVE_EFFECT;
    e.dataTransfer.setData(TASK_DRAG, dragged);
    e.dataTransfer.setData('text/plain', row?.querySelector(TASK_TEXT)?.textContent ?? '');
  }
});
listEl.addEventListener('dragover', e => {
  if (dragged && targetOf(e).closest(TASK)) e.preventDefault();
});
listEl.addEventListener('drop', e => {
  const over = /** @type {HTMLElement | null} */ (targetOf(e).closest(TASK));
  if (!dragged || !over || !current || over.matches(ELSEWHERE)) return;
  e.preventDefault();
  const id = dragged;
  dragged = null;
  // A team run can take the task while it's dragged.
  const task = taskById(id);
  if (task && locked(task)) return;
  reorderTasks(current, tasks => moveBefore(tasks, id, /** @type {string} */ (over.dataset.task)));
});
listEl.addEventListener('dragend', () => { dragged = null; });
// Dropped on an agent, its row is drawn again as In progress, and a row that's gone gets no dragend.
on(EVENTS.taskDrop, () => { dragged = null; });

// ---- What's dragged or pasted in from elsewhere ----

/**
 * What was dropped on a task: files are attached, a link or text goes at the end of its description.
 * @param {string} id
 * @param {import('./tododrop.js').Dropped} what
 */
async function dropOnTask(id, what) {
  if (what.files) return void await (page.id === id && !pageEl.hidden ? page.attach(what.files) : attach(id, what.files));
  page.flush();
  const found = findTask(id);
  if (!found || notEditable(found.task)) return;
  updateTask(found.ref, id, { details: [found.task.details, what.text].filter(Boolean).join('\n') });
  toastHere({ text: 'Added to the description', state: TOAST.done });
}

/**
 * What was dropped on the rest of the list: a new task, named after the file or the text's first line.
 * @param {ListRef} ref
 * @param {import('./tododrop.js').Dropped} what
 */
async function dropOnList(ref, what) {
  if (what.files) return void await addTaskWith(ref, { text: titleOfFile(pastedName(what.name)) }, what.files);
  const [text, ...rest] = what.text.split('\n');
  addTasks(ref, [{ text: text.trim(), details: rest.join('\n').trim() }]);
}

/** The task something on the panel belongs to, by its row or its page; none when it can't be changed. @param {HTMLElement} el */
function taskUnder(el) {
  const at = /** @type {HTMLElement | null} */ (el.closest(`${TASK}:not(${ELSEWHERE})`) ?? (page.id && pageEl.contains(el) ? pageEl : null));
  const task = at?.dataset.task ? taskById(at.dataset.task) : null;
  return at && task && !notEditable(task) ? { id: task.id, el: at } : null;
}

wireDrops({ panel, list: listEl, page: pageEl, moving: () => !!dragged, taskAt: taskUnder, listNow: () => current, onTask: dropOnTask, onList: dropOnList });

/** The tags typed in the add field (`:tag:`, `#tag`, or picked from the suggestions), taken out of it as chips under it. */
let addTags = /** @type {string[]} */ ([]);

// `:` starts a tag: the tags there are show under it. Wired first, so Enter picks one while they show.
tagCompletion(addField, { taken: () => [...addTags, ...parseTask(addField.value).tags], chosen: tag => addTagChips([tag]) });
tagCompletion(page.title, { taken: pageTags, chosen: tag => { if (!pageTags().includes(tag)) togglePageTag(tag); } });

/** The add field's tags, as chips under it. */
function renderAddTags() {
  addTagsEl.hidden = !addTags.length;
  addTagsEl.innerHTML = addTags.map(tag => `<span class="td-chip" ${chipStyle(tag)}>${escapeHtml(tag)}<button type="button" class="td-chip-drop" data-td="${ACTION.dropAddTag}" data-tag="${escapeHtml(tag)}" title="Remove" aria-label="Remove ${escapeHtml(tag)}">${ICONS.close}</button></span>`).join('');
}

/** @param {string[]} tags */
function addTagChips(tags) {
  const fresh = tags.filter(tag => !addTags.includes(tag));
  if (!fresh.length) return;
  addTags = [...addTags, ...fresh];
  renderAddTags();
}

/**
 * A chip's × under the add field: the tag goes from the new task.
 * @param {string} tag
 */
function dropAddTag(tag) {
  addTags = addTags.filter(t => t !== tag);
  renderAddTags();
  addField.focus();
}

// A tag finished in the field (`#tag ` or `:tag:`) leaves it for a chip under it.
addField.addEventListener('input', () => {
  const taken = takeTags(addField.value, addField.selectionStart ?? addField.value.length);
  if (!taken.tags.length) return;
  addField.value = taken.text;
  addField.setSelectionRange(taken.caret, taken.caret);
  addTagChips(taken.tags);
});
addField.addEventListener('keydown', e => {
  // Backspace in an empty field takes the last chip back off.
  if (e.key === 'Backspace' && !addField.value && addTags.length) {
    e.preventDefault();
    addTags = addTags.slice(0, -1);
    renderAddTags();
    return;
  }
  if (e.key !== 'Enter' || !addField.value.trim() || !current) return;
  e.preventDefault();
  const typed = parseTask(addField.value);
  if (!typed.text) return;
  const task = { text: typed.text, tags: [...addTags, ...typed.tags.filter(tag => !addTags.includes(tag))] };
  addField.value = '';
  addTags = [];
  renderAddTags();
  const [id] = addTasks(current, [task]);
  // Ctrl+Enter opens the new task's page, its title and tags as typed, the caret in its details; Escape there takes it back.
  if (id && (e.ctrlKey || e.metaKey)) {
    drafted = id;
    openPage(id, { details: true });
  }
});

/** Escape on a task Ctrl+Enter just made, with nothing more on it yet: it goes, and its title and tags go back in the add field. */
function undraft() {
  page.flush();
  const task = drafted && page.id === drafted ? taskById(drafted) : null;
  drafted = null;
  if (!task || !current || locked(task) || task.details || task.files?.length) return false;
  page.forget();
  pageOf = null;
  removeTask(current, task.id);
  addField.value = task.text;
  addTags = [...(task.tags ?? [])];
  renderAddTags();
  addField.focus();
  return true;
}

/**
 * Files pasted in the add field: a task with them, named as typed, or after the first of them.
 * @param {ListRef} ref
 * @param {File[]} files
 */
function addWithFiles(ref, files) {
  const typed = parseTask(addField.value);
  const tags = [...new Set([...addTags, ...typed.tags])];
  addField.value = '';
  addTags = [];
  renderAddTags();
  return addTaskWith(ref, { text: typed.text || titleOfFile(pastedName(files[0].name)), tags }, { content: files });
}

// Lines pasted are a task each; one line is left to the field, to be edited first. A picture or file pasted makes a task.
addField.addEventListener('paste', e => {
  const text = e.clipboardData?.getData('text') ?? '';
  const files = pastedFiles([...(e.clipboardData?.files ?? [])], text);
  if (files.length && current) {
    e.preventDefault();
    void addWithFiles(current, files);
    return;
  }
  if (!text.includes('\n') || !current) return;
  e.preventDefault();
  const tasks = tasksFromLines(text);
  if (tasks.length) addTasks(current, tasks);
});

noteArea.addEventListener('input', () => {
  fitNote();
  if (noteTimer !== null) clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    noteTimer = null;
    const list = shown();
    if (list) writeNote(list, noteArea.value);
  }, NOTE_SAVE_MS);
});
noteArea.addEventListener('focus', () => {
  writingNote = true;
});
noteArea.addEventListener('blur', () => {
  writingNote = false;
  saveNoteNow();
  const list = shown();
  if (list) renderNote(list);
});
noteArea.addEventListener('contextmenu', noteMenu);

listEl.addEventListener('keydown', e => {
  const row = /** @type {HTMLElement} */ (targetOf(e));
  if (row.matches(TASK) && !row.matches(ELSEWHERE)) rowKey(e, row);
});

issueForm.addEventListener('submit', e => e.preventDefault());

/**
 * Keys on a task: Enter or Space opens its page (not a done one's), Delete deletes it (every task selected, when it's one of
 * them), Escape ends the selection, and the arrows go up and down (with
 * the page beside the list, it follows them).
 * @param {KeyboardEvent} e
 * @param {HTMLElement} row
 */
function rowKey(e, row) {
  const task = taskById(/** @type {string} */ (row.dataset.task));
  if (!task) return;
  if (e.key === ' ' || e.key === 'Enter') openPage(task.id);
  else if (e.key === 'Delete') {
    if (selected.has(task.id)) deleteSelected();
    else deleteTask(task);
  } else if (e.key === 'Escape' && selected.size) {
    e.stopPropagation();
    const id = task.id;
    clearSelection();
    /** @type {HTMLElement | null} */ (listEl.querySelector(`[data-task="${CSS.escape(id)}"]`))?.focus();
  }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const rows = [...listEl.querySelectorAll(TASK)];
    const next = /** @type {HTMLElement | undefined} */ (rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]);
    next?.focus();
    if (next && isWide() && !next.matches(ELSEWHERE)) selectOnly(next.dataset.task ?? '');
  } else return;
  e.preventDefault();
}

searchField.addEventListener('input', () => search(searchField.value));
searchField.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeSearch(true);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    /** @type {HTMLElement | null} */ (listEl.querySelector(TASK))?.focus();
  }
});
/**
 * Left empty, the search goes back into its icon once you're elsewhere in the panel; with something in it, it stays.
 * @param {Node | null} to where the caret or the pointer went (none: a click that doesn't move the caret, as on a Mac)
 */
function leftSearch(to) {
  if (to && !query && searching && !searchBox.contains(to) && !searchButton.contains(to)) closeSearch();
}
searchBox.addEventListener('focusout', e => leftSearch(/** @type {Node | null} */ (e.relatedTarget)));
panel.addEventListener('pointerdown', e => leftSearch(/** @type {Node | null} */ (e.target)));

panel.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    e.stopPropagation();
    openSearch();
    return;
  }
  if (!dock.closeKeys(e, KEY_ID.todo)) return;
  e.preventDefault();
  e.stopPropagation();
});

button.addEventListener('click', toggleTodo);

on(EVENTS.openTodo, (/** @type {{ ref: ListRef, taskId?: string }} */ { ref, taskId }) => {
  openList(ref);
  if (taskId) revealTask(taskId);
});
// A team run started or ended: the tasks it holds lock or unlock, on the page too.
// Runs change all the time as their members work: only a change in which run holds which task draws the list again.
let holdsBefore = '';
on(EVENTS.teams, () => {
  const holds = holdsKey(teams.runs);
  if (holds === holdsBefore) return;
  holdsBefore = holds;
  if (!panel.hidden) render();
});
on(EVENTS.todo, () => {
  showCount();
  if (!panel.hidden) render();
});
// A terminal or workspace in front changed, or closed: its count, and the list shown when what it's on has gone.
on(EVENTS.profiles, () => {
  if (!panel.hidden) render();
});
for (const event of [EVENTS.focus, EVENTS.workspaces, EVENTS.tab]) {
  on(event, () => {
    follower.changed();
    showCount();
    if (!panel.hidden && !shown()) render();
    else if (!panel.hidden) showPick(/** @type {TodoList} */ (shown()));
  });
}
// A terminal a row leads to closed: its button goes.
on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => {
  if (!panel.hidden && panel.querySelector(`[data-td="${ACTION.agentTerminal}"][data-tab="${tab.id}"]`)) render();
});
// Claude Code in a task's terminal started or stopped working: its mark spins or stops.
for (const event of [EVENTS.agent, EVENTS.tab]) on(event, showWorking);
// A task's desktop notification was clicked (Always notify, js/notify.js): its list opens.
onHost(HOST.focusTerminal, m => {
  const found = findTask(m.id);
  if (found) openList(found.ref);
});
