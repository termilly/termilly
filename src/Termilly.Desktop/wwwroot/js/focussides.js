// @ts-check
// What stands beside a chat in Focus about the chat itself and its work: the prompts, the agent's plan, what it changed,
// the terminals it started and the branch. js/focussidesmore.js has the rest, js/focussideitems.js puts them together. An
// item with nothing in it is ''.

import { state, emit, runningAgent, activityOf, workOf, tabTitle, EVENTS, ACTIVITY } from './store.js';
import { escapeHtml, tabBadgeHtml, activityHtml, ICONS } from './ui.js';
import { clockOf } from './compactlines.js';
import { countsHtml, changedFiles } from './compactchanges.js';
import { withoutTasksNote } from './todomention.js';
import { SENT, sentText, withoutMergedNote } from './nextpromptrules.js';
import { isStartingOn } from './sentprompts.js';
import { earlierSource } from './chatearlier.js';
import { shortLine } from './promptlines.js';
import { gitPlaceOf } from './gitstatus.js';
import { listActivityOf } from './listactivity.js';
import { placeOf } from './worktreeplace.js';
import { pullBeside } from './pullstatus.js';
import { statusOf, statusLine } from './pullstatusrules.js';
import { GIT_TAB } from './gitwindowstate.js';
import { FOCUS_TAB } from './focuslayer.js';
import { familyLists, planOf, totalOf, marksShown } from './focuschatrules.js';
import { FORM, SIDE_ITEM } from './focussiderules.js';
import { draftMarkHtml } from './draftmark.js';
import { nameHtml, limitedHtml, MAX_ROWS } from './focussiderows.js';

/** @typedef {import('./chatprompts.js').OwnPrompt} OwnPrompt */
/** @typedef {import('./focussiderows.js').SideContext} SideContext */

/** The prompt the feed is at. */
export const READING = 'reading';
/** What a row does: goes to a prompt (its place among the feed's) or to a part of its answer (its place in the list), or opens the Git window. */
export const PROMPT = 'data-beside-prompt';
export const PART = 'data-beside-part';
const OPENS = 'data-beside-open';
const OPEN = Object.freeze({ git: 'git', changes: 'changes', pull: 'pull' });
/** A long prompt's tooltip ends here. */
const TITLE_CHARS = 400;
const IN_GIT = 'Open in the Git window';
/** What a terminal that still runs is doing. @type {readonly string[]} */
const RUNS = Object.freeze([ACTIVITY.spin, ACTIVITY.percent]);
/** Whether a terminal still runs or needs the user, whatever Settings show of it. @param {Tab} tab */
const isGoing = tab => isStartingOn(tab) || RUNS.includes(workOf(tab)?.kind ?? '') || listActivityOf(tab)?.kind === ACTIVITY.needs;

// ---- The prompts ----

/**
 * Who may be asked for a prompt's short line: the agent it went to, but not a server's, a team's, or one whose terminal keeps no history.
 * @param {Tab} tab
 * @param {string} key its line's
 */
const shortenerOf = (tab, key) => (tab.agent?.remote || tab.virtual || tab.team || tab.noHistory ? null : earlierSource(tab, key)?.agent ?? runningAgent(tab));

/** A prompt as it's listed: in short, and its start for a tooltip. @param {Tab} tab @param {OwnPrompt} prompt */
export function promptSays(tab, { line }) {
  const text = withoutMergedNote(withoutTasksNote(line.text));
  return { name: shortLine(text, shortenerOf(tab, line.key)), title: text.slice(0, TITLE_CHARS) };
}

/** A part of the answer being read. @param {import('./chatparts.js').ChatPart} part @param {number} n @param {string} [before] */
export const partRow = ({ name }, n, before = '') => `<button class="beside-row" ${PART}="${n}" title="${escapeHtml(name)}">${before}${nameHtml(name)}</button>`;

/** A prompt as a row that goes to it. @param {Tab} tab @param {OwnPrompt} prompt @param {boolean} isRead whether the feed is at it */
function promptRow(tab, prompt, isRead) {
  const { name, title } = promptSays(tab, prompt), { line, at } = prompt;
  return `<button class="beside-row${isRead ? ` ${READING}` : ''}" ${PROMPT}="${at}" title="${escapeHtml(title)}">${nameHtml(name)}`
    + `${line.at == null ? '' : `<small>${escapeHtml(clockOf(line.at))}</small>`}</button>`;
}

/** My prompts: the chat's, newest first, with as many as it takes to have the one being read among them. @param {SideContext} c */
export const promptsHtml = ({ tab, prompts, at, all }) => limitedHtml(SIDE_ITEM.prompts, prompts.map((prompt, i) => ({ prompt, i })).reverse(),
  ({ prompt, i }) => promptRow(tab, prompt, i === at), { all, most: Math.max(MAX_ROWS, at < 0 ? 0 : prompts.length - at) });

/**
 * A mark per prompt, and the list they open (css/focuschat.css shows it under the mouse, and with the keyboard on it).
 * @param {Tab} tab
 * @param {OwnPrompt[]} prompts
 * @param {number} reading
 */
export function marksHtml(tab, prompts, reading) {
  if (!prompts.length) return '';
  const [from, to] = marksShown(prompts.length, reading);
  const marks = prompts.slice(from, to).map((_, i) => `<i${from + i === reading ? ` class="${READING}"` : ''}></i>`).join('');
  return `<button class="beside-marks" aria-label="Your prompts">${marks}</button><div class="beside-marklist"><p class="ew-cap">Your prompts</p>${prompts.map((prompt, i) => promptRow(tab, prompt, i === reading)).join('')}</div>`;
}

// ---- The work ----

/** An agent on its way to its first prompt says nothing of itself yet: it spins as one that works. @param {Tab} tab @returns {import('./store.js').Activity | null} */
const startingActivity = tab => (isStartingOn(tab) && state.settings.interface.showActivity !== false ? { kind: ACTIVITY.spin, title: sentText(SENT.starting, null) } : null);

/** @param {Tab} tab @param {import('./store.js').Activity | null} says what shows of it */
function terminalHtml(tab, says) {
  const activity = says ?? startingActivity(tab);
  return `<button class="beside-row${activity?.kind === ACTIVITY.needs ? ' needs' : ''}" ${FOCUS_TAB}="${escapeHtml(tab.id)}" title="${escapeHtml(tabTitle(tab))}">`
    + `${tabBadgeHtml(tab)}${nameHtml(tabTitle(tab))}${draftMarkHtml(tab)}${tab.attention ? '<span class="attn"></span>' : ''}${activityHtml(activity)}</button>`;
}

/** The chat's family but itself: all of it, or only what still runs or needs the user. @param {SideContext} c */
const terminalsShown = ({ tab, family, form }) => family.filter(other => other.id !== tab.id && (form !== FORM.going || isGoing(other)));

/** Whether one of the chat's terminals needs the user. @param {{ tab: Tab, family: Tab[] }} c */
export const needsLook = ({ tab, family }) => family.some(other => other.id !== tab.id && listActivityOf(other)?.kind === ACTIVITY.needs);

/** How many terminals are listed, for the heading in Agentic. @param {SideContext} c */
export const terminalsCount = c => terminalsShown(c).length;

/** The terminals as rows. What a started one lists says who started whom. @param {SideContext} c */
export function terminalsHtml(c) {
  const { tab, family, form } = c;
  if (form === FORM.going) return terminalsShown(c).map(other => terminalHtml(other, listActivityOf(other))).join('');
  const lists = familyLists(family, tab.id);
  return lists.map(({ heading, tabs }) => (lists.length > 1 || tabs[0]?.id === family[0].id ? `<p class="beside-sub">${heading}</p>` : '')
    + tabs.map(other => terminalHtml(other, activityOf(other))).join('')).join('');
}

/** How far the agent's plan is, for its heading. @param {SideContext} c */
export function planCount({ tab }) {
  const plan = planOf(tab.compact?.lines ?? []);
  return `${plan.filter(step => step.done).length} of ${plan.length}`;
}

/** The agent's to do list as it last wrote it. @param {SideContext} c */
export const planHtml = ({ tab }) => planOf(tab.compact?.lines ?? [])
  .map(({ text, done }) => `<div class="beside-step${done ? ' done' : ''}">${done ? ICONS.tick : '<i></i>'}<span>${escapeHtml(text)}</span></div>`).join('');

/** @param {string} name @param {{ added: number, removed: number }} counts @param {string} [path] */
const changedRow = (name, counts, path) => `<button class="beside-row" ${OPENS}="${OPEN.changes}" title="${path ? `${escapeHtml(path)}\n` : ''}${IN_GIT}">${nameHtml(name)}<small>${countsHtml(counts)}</small></button>`;

/** All the agent changed in one row, or the files the prompt being read changed. @param {SideContext} c */
export function changesHtml({ tab, form, turn, all }) {
  if (!state.settings.changes.enabled) return '';
  if (form === FORM.prompt) return limitedHtml(SIDE_ITEM.changes, changedFiles(turn()), file => changedRow(file.path.split(/[\\/]/).at(-1) ?? '', file, file.path), { all });
  const { files, ...counts } = totalOf(tab.changes ?? []);
  return files ? changedRow(`${files.toLocaleString()} file${files === 1 ? '' : 's'}`, counts) : '';
}

/** @param {Tab} tab */
function pullHtml(tab) {
  const pull = pullBeside(tab);
  if (!pull) return '';
  const status = escapeHtml(statusLine(pull));
  return `<button class="beside-row" ${OPENS}="${OPEN.pull}" title="${escapeHtml(pull.title)}\n${status}" data-pull-status="${statusOf(pull)}">${nameHtml(`Pull request #${pull.number}`)}<small class="beside-pull">${status}</small></button>`;
}

/** The branch it works on, and its pull request. @param {SideContext} c */
export function branchHtml({ tab }) {
  const { branch } = placeOf(tab);
  const row = branch && gitPlaceOf(tab) ? `<button class="beside-row" ${OPENS}="${OPEN.git}" title="${escapeHtml(branch)}\n${IN_GIT}">${ICONS.git}${nameHtml(branch)}</button>` : '';
  return row + pullHtml(tab);
}

/** Opens what a row is about in the Git window; terminals are js/focusstrip.js's. @param {Tab} tab @param {Element} row */
export function openBeside(tab, row) {
  const what = row.getAttribute(OPENS);
  const git = what === OPEN.git ? gitPlaceOf(tab) : null, pull = what === OPEN.pull ? pullBeside(tab) : null;
  if (what === OPEN.changes) emit(EVENTS.openAgentChanges, { tab });
  else if (git) emit(EVENTS.openGit, git);
  else if (pull) emit(EVENTS.openGit, { folder: pull.root, show: GIT_TAB.pulls, pull: { number: pull.number, state: pull.state } });
}
