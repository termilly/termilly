// @ts-check
// A run's Summary view (research/mockups/team-finish, picked: A then B): once every task is accepted, what was asked,
// what each task does now, how it was checked, what was noticed and what it cost; beside it, where the changes go and
// Finish the run. While it finishes the same column shows each step as it happens, then what was done, with Undo the
// merge and Close the run. Only drawn here; js/teamrun.js wires the clicks.

import { escapeHtml, ICONS } from './ui.js';
import { FINISH_CHANGES, FINISH_STEP_STATE, TEAM_ACTION, TEAM_INBOX, TEAM_TASK_STATE, TEAM_ROLE } from './constants.js';
import { agentBadge, iconHtml, stateWord } from './teamviews.js';
import { summaryActivityHtml, timeOf, ACT_FILTER } from './teamactivity.js';
import { resolveHtml, mergeHeld } from './teamresolve.js';
import { reviewersText } from './teamaccept.js';
import { goalInShortHtml, FOLD } from './teamshort.js';
import { andList, approversOf, isReview } from './teamwho.js';

/** What a click in the summary does besides TEAM_ACTION: add something noticed to To do, open the pull request, show a Markdown file. */
export const SUMMARY_ACT = Object.freeze({ addTodo: 'addTodo', openPr: 'openPr', openFile: 'openFile' });
/** The choice inputs' data-tm-fin names, as FinishChoice's fields. */
export const FIN_FIELD = Object.freeze({ changes: 'changes', removeWorktrees: 'removeWorktrees', deleteBranches: 'deleteBranches', tickTodo: 'tickTodo', saveSummary: 'saveSummary' });
/** Where a saved summary goes (C#: TeamEngine.SummaryFolder). */
const SUMMARY_FOLDER = 'docs/team-runs';
/** How much of a commit's id is shown. */
const SHORT_COMMIT = 7;
/** Where a goal's first line is cut short when the Orchestrator wrote no line of its own. */
const GOAL_LINE_LENGTH = 200;
const NOT_ACCEPTED = 'Not accepted';
const MINUTE_MS = 60_000;
/** The steps' heading: while Finish the run goes on, then once it ended (one step failed, or all done). */
const STEPS_TITLE = Object.freeze({ finishing: 'Finishing', stopped: 'Stopped', done: 'Done' });
const HOUR_MINUTES = 60;

/**
 * What's picked before you change anything: merge when it can, else a pull request; worktrees and branches removed, To do
 * ticked, the summary not saved in the repository.
 * @param {import('./teamstate.js').TeamRun} run
 * @returns {import('./teamstate.js').FinishChoice}
 */
export const defaultChoice = run => ({
  changes: run.summary?.merge?.ok === false ? FINISH_CHANGES.pullRequest : FINISH_CHANGES.merge,
  removeWorktrees: true, deleteBranches: true, tickTodo: hasTodo(run), saveSummary: false,
});

/** @param {import('./teamstate.js').TeamRun} run */
const hasTodo = run => !!run.todo || run.alsoTodo.length > 0;

/** @param {import('./teamstate.js').ChangeCount} c */
const lines = c => `<span class="tm-add">+${c.added}</span> <span class="tm-del">-${c.removed}</span>`;

/** @param {number} n @param {string} one @param {string} [many] */
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Activity under the summary until you open it (08A). */
const ACTIVITY_FOLDED = Object.freeze({ folded: true, filter: ACT_FILTER.all });

/**
 * The Summary view: the summary with Activity under it, and its side column.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').FinishChoice} choice
 * @param {{ folded: boolean, filter: string }} [activity] Activity folded or open, and its filter
 */
export function summaryHtml(run, choice, activity = ACTIVITY_FOLDED) {
  const summary = /** @type {import('./teamstate.js').RunSummary} */ (run.summary);
  return `<div class="tm-sum"><div class="tm-sum-left"><div class="tm-sum-main">${verdictHtml(summary)}
      <div class="tm-sum-lab">The goal</div>${goalHtml(run)}${filesHtml(run)}
      ${statsHtml(run, summary)}
      <div class="tm-sum-lab">What was done</div>${run.tasks.map(t => taskHtml(run, t, summary)).join('')}
      ${checksHtml(run)}${noticedHtml(summary)}${costHtml(run)}</div>${summaryActivityHtml(run, activity)}</div>
    <div class="tm-sum-side">${run.finish ? stepsHtml(run.finish) : choiceHtml(run, choice)}</div></div>`;
}

/**
 * The goal in one line and a closed box: as you wrote it, without the text of the files picked, which are linked under it.
 * @param {import('./teamstate.js').TeamRun} run
 */
const goalHtml = run => goalInShortHtml(run.asked ? { ...run, goal: run.asked, files: [] } : run, { fold: FOLD.summaryGoal, longest: GOAL_LINE_LENGTH });

/** @param {import('./teamstate.js').RunSummary} summary */
const verdictHtml = summary => `<div class="tm-verdict ${summary.met ? 'ok' : 'warn'}">${iconHtml(summary.met ? ICONS.tick : ICONS.info)}
  <div><b>${summary.met ? 'The goal is met' : 'The goal isn\'t met'}</b>${summary.text ? `<span>${escapeHtml(summary.text)}</span>` : ''}</div></div>`;

/**
 * The numbers in a row: tasks, files and lines, time, cost.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunSummary} summary
 */
function statsHtml(run, summary) {
  const accepted = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
  const stat = (/** @type {string} */ big, /** @type {string} */ small) => `<div class="tm-stat"><b>${big}</b><span>${small}</span></div>`;
  const total = summary.total;
  const limit = run.team.costLimit > 0 ? ` of $${run.team.costLimit.toFixed(0)}` : '';
  return `<div class="tm-stats">${stat(`${accepted} of ${run.tasks.length}`, 'tasks accepted')}
    ${total ? stat(String(total.files), `${total.files === 1 ? 'file' : 'files'} ${lines(total)}`) : ''}
    ${stat(took(run.started, summary.at), `${timeOf(run.started)} to ${timeOf(summary.at)}`)}
    ${stat(`$${run.cost.toFixed(2)}`, `${limit ? `${limit.trim()}, ` : ''}Claude Code only`)}</div>`;
}

/** How long from one time to another, in hours and minutes. @param {string} from @param {string} to */
function took(from, to) {
  const minutes = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / MINUTE_MS));
  return minutes >= HOUR_MINUTES ? `${Math.floor(minutes / HOUR_MINUTES)} h ${minutes % HOUR_MINUTES} min` : `${minutes} min`;
}

/**
 * An accepted task's review: one nobody was to review says so, however it was approved.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunTask} t
 * @param {string} review
 */
function reviewedText(run, t, review) {
  const approvers = approversOf(run, t);
  if (!approvers.length) return t.rounds ? `Not reviewed, ${review}` : 'Not reviewed';
  return `Reviewed${approvers.some(a => a.specialist) ? ` by ${reviewersText(run, t)}` : ''}, ${review}`;
}

/**
 * Who built it and who reviewed it, where a specialist did either; a review says which task it was of.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunTask} t
 * @param {string} review how review went; empty for a task not accepted
 */
function metaText(run, t, review) {
  if (isReview(t)) return t.state === TEAM_TASK_STATE.landed ? `${t.who} reviewed ${t.after.map(n => `#${n}`).join(', ')}` : NOT_ACCEPTED;
  if (t.role === TEAM_ROLE.designer) return review ? stateWord(TEAM_TASK_STATE.landed) : NOT_ACCEPTED;
  const reviewed = review ? reviewedText(run, t, review) : NOT_ACCEPTED;
  return t.who ? `Built by ${t.who}. ${reviewed}` : reviewed;
}

/**
 * One task: what it does now (the Orchestrator's sentence, else its builder's report), its numbers, how review went.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunTask} t
 * @param {import('./teamstate.js').RunSummary} summary
 */
function taskHtml(run, t, summary) {
  const accepted = t.state === TEAM_TASK_STATE.landed;
  const says = summary.tasks.find(n => n.number === t.number)?.says || t.summary || '';
  const numbers = [t.changes ? `<span class="tm-sum-files">${count(t.changes.files, 'file')}</span> ${lines(t.changes)}` : '',
    t.commit ? `<code>${escapeHtml(t.commit.slice(0, SHORT_COMMIT))}</code>` : ''].join(' ');
  const review = t.rounds ? `went back ${count(t.rounds, 'time')}${t.findings ? `: ${t.findings}` : ''}` : 'approved first time';
  return `<div class="tm-sum-task${accepted ? '' : ' not'}">${iconHtml(accepted ? ICONS.tick : ICONS.info)}<div>
    <div class="tm-sum-th"><span class="tm-tnum">#${t.number}</span><b>${escapeHtml(t.title)}</b><span class="tm-sum-num">${numbers}</span></div>
    ${says ? `<div class="tm-sum-says">${escapeHtml(says)}</div>` : ''}<div class="tm-sum-meta">${escapeHtml(metaText(run, t, accepted ? review : ''))}</div></div></div>`;
}

/**
 * Which accepted tasks the team's Reviewer approved: all of them, or by number where some (a design) weren't reviewed.
 * @param {import('./teamstate.js').TeamRun} run
 */
function teamReviewText(run) {
  const accepted = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed && !isReview(t));
  const reviewed = accepted.filter(t => approversOf(run, t).some(a => !a.specialist));
  if (!reviewed.length) return '';
  if (reviewed.length === accepted.length) return 'Every task was reviewed by the Reviewer before it was accepted';
  const numbers = andList(reviewed.map(t => `#${t.number}`));
  return `${numbers} ${reviewed.length === 1 ? 'was' : 'were'} reviewed by the Reviewer before being accepted`;
}

/** @param {import('./teamstate.js').TeamRun} run */
function checksHtml(run) {
  const answered = run.inbox.filter(i => i.kind === TEAM_INBOX.question && i.answer).length;
  const rows = [
    run.check && run.checkedAt ? `<code>${escapeHtml(run.check)}</code> passed on ${escapeHtml(run.teamBranch)} at ${timeOf(run.checkedAt)}, after the last task` : '',
    escapeHtml(teamReviewText(run)),
    ...run.tasks.filter(row => isReview(row) && row.state === TEAM_TASK_STATE.landed).map(row => escapeHtml(`${row.who} reviewed ${row.after.map(n => `#${n}`).join(', ')} before it was accepted`)),
    answered ? `You answered ${count(answered, 'question')}` : '',
  ].filter(Boolean);
  return rows.length ? `<div class="tm-sum-lab">How it was checked</div><div class="tm-sum-checks">${rows.map(r => `<div>${iconHtml(ICONS.tick)}<span>${r}</span></div>`).join('')}</div>` : '';
}

/** @param {import('./teamstate.js').RunSummary} summary */
const noticedHtml = summary => (summary.noticed.length ? `<div class="tm-sum-lab">Noticed on the way</div>${summary.noticed.map(n =>
  `<div class="tm-sum-noticed"><span>${escapeHtml(n)}</span><button class="btn small" data-tm="${SUMMARY_ACT.addTodo}" data-text="${escapeHtml(n)}">Add to To do</button></div>`).join('')}` : '');

/** @param {import('./teamstate.js').TeamRun} run */
function costHtml(run) {
  const spent = run.members.filter(m => m.cost > 0);
  return spent.length ? `<div class="tm-sum-lab">Cost</div><div class="tm-sum-cost">${spent.map(m =>
    `<span>${agentBadge(m.agent)}${escapeHtml(m.name)} <b>$${m.cost.toFixed(2)}</b></span>`).join('')}</div>` : '';
}

/**
 * Where the changes are, and what Finish the run does.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').FinishChoice} choice
 */
function choiceHtml(run, choice) {
  const merge = run.summary?.merge;
  const base = escapeHtml(run.baseBranch), team = escapeHtml(run.teamBranch);
  const commits = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed && !isReview(t)).length;
  // Merge stays pickable when it can't merge yet: you may check out the branch meanwhile; the merge says if it still can't.
  const option = (/** @type {string} */ value, /** @type {string} */ title, /** @type {string} */ sub, off = false) =>
    `<label class="tm-fin-opt${choice.changes === value ? ' on' : ''}${off ? ' off' : ''}"><input type="radio" name="tm-fin-changes" data-tm-fin="${FIN_FIELD.changes}" value="${value}"${choice.changes === value ? ' checked' : ''}${off ? ' disabled' : ''}>
      <span><b>${title}</b><i>${sub}</i></span></label>`;
  const tick = (/** @type {keyof import('./teamstate.js').FinishChoice} */ field, /** @type {string} */ text, sub = '', off = false) =>
    `<label class="dialog-check tm-fin-tick${off ? ' off' : ''}"><input type="checkbox" data-tm-fin="${field}"${choice[field] && !off ? ' checked' : ''}${off ? ' disabled' : ''}><span>${text}${sub ? `<i>${sub}</i>` : ''}</span></label>`;
  // A branch checked out in a worktree can't go: the branches only with the worktrees. Not merged, the team branch stays.
  const branchesSub = choice.changes === FINISH_CHANGES.merge ? 'Once their work is merged' : `Only the members': ${team} is kept`;
  return `<div class="tm-sum-lab">Where the changes are</div>
    <p class="tm-fin-where">On <b>${team}</b>, ${count(commits, 'task')}. Your branch <b>${base}</b> doesn't have them yet. Nothing is pushed.</p>
    ${option(FINISH_CHANGES.merge, `Merge into ${base}`, merge?.why ? escapeHtml(merge.why) : 'No conflicts. Nothing is pushed.', mergeHeld(run))}
    ${resolveHtml(run)}
    ${option(FINISH_CHANGES.pullRequest, 'Open a pull request', `Pushes ${team} to GitHub, the summary as its description`)}
    ${option(FINISH_CHANGES.keep, 'Keep the branch', 'Merge it later yourself')}
    ${tick(FIN_FIELD.removeWorktrees, 'Remove the run\'s worktrees')}
    ${tick(FIN_FIELD.deleteBranches, 'Delete the run\'s branches', branchesSub, !choice.removeWorktrees)}
    ${hasTodo(run) ? tick(FIN_FIELD.tickTodo, 'Mark the To do tasks done') : ''}
    ${tick(FIN_FIELD.saveSummary, 'Save the summary in the repository', `As a file in ${SUMMARY_FOLDER}, committed on ${team}`)}
    <div class="tm-fin-acts"><button class="btn primary" data-tm="${TEAM_ACTION.finish}">Finish the run</button></div>`;
}

/**
 * What Finish the run does, each step as it happens; once it ended, what was done, with Undo the merge and Close the run.
 * @param {import('./teamstate.js').RunFinish} finish
 */
function stepsHtml(finish) {
  const failed = finish.steps.some(s => s.state === FINISH_STEP_STATE.failed);
  const title = !finish.ended ? STEPS_TITLE.finishing : failed ? STEPS_TITLE.stopped : STEPS_TITLE.done;
  const undo = finish.ended && finish.mergeCommit && !finish.undone
    ? `<p class="tm-fin-undo">Changed your mind? <button class="link-btn" data-tm="${TEAM_ACTION.undoMerge}">Undo the merge</button> works until you push.</p>` : '';
  const pr = finish.pullRequestUrl ? `<button class="btn small" data-tm="${SUMMARY_ACT.openPr}" data-url="${escapeHtml(finish.pullRequestUrl)}">Open on GitHub</button>` : '';
  const act = finish.ended ? `<button class="btn${failed ? '' : ' primary'}" data-tm="${TEAM_ACTION.closeRun}">Close the run</button>` : '<button class="btn primary" disabled>Finishing</button>';
  // Once you fixed what stopped it: nothing done yet, back to the choices; past a step, on from the one that failed.
  const again = finish.ended && failed && !finish.undone
    ? `<button class="btn primary" data-tm="${TEAM_ACTION.finishAgain}">Try again</button>` : '';
  return `<div class="tm-sum-lab">${title}</div>${finish.steps.map(stepHtml).join('')}${undo}
    <div class="tm-fin-acts">${pr}${act}${again}</div>`;
}

/** @param {import('./teamstate.js').FinishStep} s */
const stepHtml = s => `<div class="tm-sdo sdo-${s.state}"><span class="tm-sdo-mark">${s.state === FINISH_STEP_STATE.done ? ICONS.tick : ''}</span>
  <span class="tm-sdo-t"><b>${escapeHtml(s.text)}</b>${s.detail ? `<i>${escapeHtml(s.detail)}</i>` : ''}</span></div>`;

/**
 * The goal card (research/mockups/team-finish, 09A), in the notification center and on the run's page: the verdict,
 * the Orchestrator's sentence, Termilly's numbers, and where the changes are.
 * @param {import('./teamstate.js').TeamRun} run
 */
export function goalDetailsHtml(run) {
  const summary = run.summary;
  if (!summary) return '';
  const accepted = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
  const limit = run.team.costLimit > 0 ? ` of $${run.team.costLimit.toFixed(0)}` : '';
  const numbers = [`<b>${accepted} of ${run.tasks.length}</b> accepted`,
    summary.total ? `<b>${summary.total.files}</b> ${summary.total.files === 1 ? 'file' : 'files'} ${lines(summary.total)}` : '',
    run.check && run.checkedAt ? `<b>${escapeHtml(run.check)}</b> passed ${timeOf(run.checkedAt)}` : '',
    `<b>$${run.cost.toFixed(2)}</b>${limit}`].filter(Boolean);
  // Unchecked (git couldn't say): nothing claimed about conflicts.
  const merges = !summary.merge ? '' : summary.merge.ok ? `Merges into ${escapeHtml(run.baseBranch)} without conflicts. ${summary.merge.why ? `${escapeHtml(summary.merge.why)} ` : ''}` : `${escapeHtml(summary.merge.why)} `;
  return `<div class="tm-goal ${summary.met ? 'ok' : 'warn'}">${iconHtml(summary.met ? ICONS.tick : ICONS.info)}<b>${summary.met ? 'The goal looks met' : 'The goal isn\'t met'}</b>
    <span class="tm-goal-sub">Read the summary, then finish the run</span></div>
    ${summary.text ? `<div class="tm-goal-text">${escapeHtml(summary.text)}</div>` : ''}<div class="tm-goal-nums">${numbers.map(n => `<span>${n}</span>`).join('')}</div>
    <div class="tm-goal-where">${iconHtml(ICONS.git)}<span>On ${escapeHtml(run.teamBranch)}. ${merges}Nothing is pushed.</span></div>`;
}

/**
 * The Markdown files picked for the run, each a link to the file.
 * @param {import('./teamstate.js').TeamRun} run
 */
function filesHtml(run) {
  const files = run.files ?? [];
  return files.length ? `<div class="tm-sum-picked">${files.map(path =>
    `<button class="btn small" data-tm="${SUMMARY_ACT.openFile}" data-path="${escapeHtml(path)}" title="${escapeHtml(path)}">${escapeHtml(path.split(/[\\/]/).pop() ?? path)}</button>`).join('')}</div>` : '';
}
