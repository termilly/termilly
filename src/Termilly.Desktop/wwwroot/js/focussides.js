// @ts-check
// What stands left and right of a chat in Focus (js/focuschat.js places it), by the setting: Contents, with the prompts
// at the left, the one being read opened into its parts, and the plan, the terminals and the branch at the right; or
// Quiet edges, with a mark per prompt, and only the terminals still at it and the total of the changes. A section with
// nothing in it isn't there.

import { state, emit, activityOf, workOf, tabTitle, EVENTS, ACTIVITY } from './store.js';
import { escapeHtml, tabBadgeHtml, activityHtml, ICONS } from './ui.js';
import { clockOf } from './compactlines.js';
import { countsHtml } from './compactchanges.js';
import { withoutTasksNote } from './todomention.js';
import { withoutMergedNote } from './nextpromptrules.js';
import { gitPlaceOf } from './gitstatus.js';
import { listActivityOf } from './listactivity.js';
import { placeOf } from './worktreeplace.js';
import { pullBeside } from './pullstatus.js';
import { statusOf, statusLine } from './pullstatusrules.js';
import { GIT_TAB } from './gitwindowstate.js';
import { FOCUS_TAB } from './focuslayer.js';
import { familyLists, planOf, totalOf, marksShown } from './focuschatrules.js';

/** @typedef {import('./chatprompts.js').OwnPrompt} OwnPrompt */

/** The prompt the feed is at. */
export const READING = 'reading';
/** What a row does: goes to a prompt (its place among the feed's) or to a part of its answer (its place in the list), or opens the Git window. */
export const PROMPT = 'data-beside-prompt';
export const PART = 'data-beside-part';
const OPENS = 'data-beside-open';
const OPEN = Object.freeze({ git: 'git', changes: 'changes', pull: 'pull' });
/** A long prompt's tooltip ends here. */
const TITLE_CHARS = 400;
const CHANGES = 'Changes';
const IN_GIT = 'Open in the Git window';
/** What a terminal that still runs is doing. @type {readonly string[]} */
const RUNS = Object.freeze([ACTIVITY.spin, ACTIVITY.percent]);
/** Whether a terminal still runs or needs the user, whatever Settings show of it. @param {Tab} tab */
const isGoing = tab => RUNS.includes(workOf(tab)?.kind ?? '') || listActivityOf(tab)?.kind === ACTIVITY.needs;

/** @param {string} heading @param {string[]} rows */
const listHtml = (heading, rows) => (rows.length ? `<p class="ew-cap">${heading}</p>${rows.join('')}` : '');
/** @param {string} name */
const nameHtml = name => `<span class="beside-name">${escapeHtml(name)}</span>`;

// ---- Left ----

/**
 * The prompts as rows, with the parts of the one being read under it.
 * @param {OwnPrompt[]} prompts
 * @param {number} reading
 * @param {import('./chatparts.js').ChatPart[]} [parts]
 */
const promptRows = (prompts, reading, parts = []) => prompts.map(({ line, at }, i) => {
  const text = withoutMergedNote(withoutTasksNote(line.text));
  const under = i === reading && parts.length
    ? `<div class="beside-parts">${parts.map(({ name }, n) => `<button class="beside-row" ${PART}="${n}" title="${escapeHtml(name)}">${nameHtml(name)}</button>`).join('')}</div>` : '';
  return `<button class="beside-row${i === reading ? ` ${READING}` : ''}" ${PROMPT}="${at}" title="${escapeHtml(text.slice(0, TITLE_CHARS))}">${nameHtml(text.replace(/\s+/g, ' ').trim())}`
    + `${line.at == null ? '' : `<small>${escapeHtml(clockOf(line.at))}</small>`}</button>${under}`;
});

/** @param {OwnPrompt[]} prompts @param {number} reading @param {import('./chatparts.js').ChatPart[]} parts */
export const contentsHtml = (prompts, reading, parts) => listHtml('Contents', promptRows(prompts, reading, parts));

/**
 * A mark per prompt, and the list they open (css/focuschat.css shows it under the mouse, and with the keyboard on it).
 * @param {OwnPrompt[]} prompts
 * @param {number} reading
 */
export function marksHtml(prompts, reading) {
  if (!prompts.length) return '';
  const [from, to] = marksShown(prompts.length, reading);
  const marks = prompts.slice(from, to).map((_, i) => `<i${from + i === reading ? ` class="${READING}"` : ''}></i>`).join('');
  return `<button class="beside-marks" aria-label="Your prompts">${marks}</button><div class="beside-marklist">${listHtml('Your prompts', promptRows(prompts, reading))}</div>`;
}

// ---- Right ----

/** @param {Tab} tab @param {import('./store.js').Activity | null} activity what shows of it */
function terminalHtml(tab, activity) {
  return `<button class="beside-row${activity?.kind === ACTIVITY.needs ? ' needs' : ''}" ${FOCUS_TAB}="${escapeHtml(tab.id)}" title="${escapeHtml(tabTitle(tab))}">`
    + `${tabBadgeHtml(tab)}${nameHtml(tabTitle(tab))}${tab.attention ? '<span class="attn"></span>' : ''}${activityHtml(activity)}</button>`;
}

/** The agent's to do list as it last wrote it. @param {Tab} tab */
function planHtml(tab) {
  const plan = planOf(tab.compact?.lines ?? []);
  const rows = plan.map(({ text, done }) => `<div class="beside-step${done ? ' done' : ''}">${done ? ICONS.tick : '<i></i>'}<span>${escapeHtml(text)}</span></div>`);
  return listHtml(`Plan ${plan.filter(step => step.done).length} of ${plan.length}`, rows);
}

/** All its agent changed, in one row. @param {Tab} tab @returns {string[]} */
function totalRows(tab) {
  const { files, added, removed } = totalOf(state.settings.changes.enabled ? tab.changes ?? [] : []);
  if (!files) return [];
  const counts = countsHtml({ added, removed });
  return [`<button class="beside-row" ${OPENS}="${OPEN.changes}" title="${IN_GIT}">${nameHtml(`${files.toLocaleString()} file${files === 1 ? '' : 's'}`)}<small>${counts}</small></button>`];
}

/** @param {Tab} tab @returns {string[]} */
function branchRows(tab) {
  const { branch } = placeOf(tab);
  return branch && gitPlaceOf(tab) ? [`<button class="beside-row" ${OPENS}="${OPEN.git}" title="${escapeHtml(branch)}\n${IN_GIT}">${ICONS.git}${nameHtml(branch)}</button>`] : [];
}

/** @param {Tab} tab @returns {string[]} */
function pullRows(tab) {
  const pull = pullBeside(tab);
  if (!pull) return [];
  const status = escapeHtml(statusLine(pull));
  return [`<button class="beside-row" ${OPENS}="${OPEN.pull}" title="${escapeHtml(pull.title)}\n${status}" data-pull-status="${statusOf(pull)}">${nameHtml(`Pull request #${pull.number}`)}<small class="beside-pull">${status}</small></button>`];
}

/** Where the work stands: its plan, its terminals, and its branch with what it changed. @param {Tab} tab @param {Tab[]} family */
export function progressHtml(tab, family) {
  const terminals = familyLists(family, tab.id).map(list => listHtml(list.heading, list.tabs.map(other => terminalHtml(other, activityOf(other))))).join('');
  const branch = branchRows(tab);
  return planHtml(tab) + terminals + listHtml(branch.length ? 'Branch' : CHANGES, [...branch, ...totalRows(tab), ...pullRows(tab)]);
}

/** Only what still runs or needs the user, and the total of the changes. @param {Tab} tab @param {Tab[]} family */
export function quietHtml(tab, family) {
  const going = family.filter(other => other.id !== tab.id && isGoing(other));
  return listHtml('Still going', going.map(other => terminalHtml(other, listActivityOf(other)))) + listHtml(CHANGES, totalRows(tab));
}

/** Opens what a row at the right is about in the Git window; terminals are js/focusstrip.js's. @param {Tab} tab @param {Element} row */
export function openBeside(tab, row) {
  const what = row.getAttribute(OPENS);
  const git = what === OPEN.git ? gitPlaceOf(tab) : null, pull = what === OPEN.pull ? pullBeside(tab) : null;
  if (what === OPEN.changes) emit(EVENTS.openAgentChanges, { tab });
  else if (git) emit(EVENTS.openGit, git);
  else if (pull) emit(EVENTS.openGit, { folder: pull.root, show: GIT_TAB.pulls, pull: { number: pull.number, state: pull.state } });
}
