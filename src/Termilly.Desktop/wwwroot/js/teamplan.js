// @ts-check
// The plan before a run starts (research/mockups/team-plan, 2A): while it waits for you, the run's page shows it in
// full in place of the Map (js/teamrun.js): the goal, how the Orchestrator would do it, what Termilly knows (team,
// branch, check, cost limit), each task with Done when and its files, what's left out and its questions for you, then
// a change to send, Abort and Approve the plan (js/teamplanact.js). The notification center's card (js/teaminbox.js) is the
// short form.

import { escapeHtml, ICONS } from './ui.js';
import { TEAM_ACTION, TEAM_ROLE } from './constants.js';
import { iconHtml, TEAM_ICON } from './teamviews.js';

/** Clicks in the plan the page keeps itself: a choice picked for one of its questions. */
export const PLAN_ACT = Object.freeze({ pick: 'planPick' });
/** The choices picked for each plan's questions (by its item: a plan proposed again starts afresh), until you approve. @type {Map<string, string[]>} */
const picks = new Map();

/**
 * The typed answer's key, for a question with no choices: kept with the page's other drafts.
 * @param {string} plan the plan's item @param {number} index
 */
export const answerKey = (plan, index) => `${plan}:${index}`;

/**
 * Your answers to the plan's questions, in order: the choice picked, else what was typed, else empty (the
 * Orchestrator's suggestion is taken).
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ id: string }} plan the plan's item
 * @param {(key: string) => string} draftOf what's typed in a field, by its key
 */
export const answersOf = (run, plan, draftOf) => (run.planQuestions ?? []).map((_, i) => picks.get(plan.id)?.[i] || draftOf(answerKey(plan.id, i)).trim());

/**
 * Picks a choice for one of the plan's questions.
 * @param {{ id: string }} plan the plan's item @param {number} index @param {string} choice
 */
export function pickAnswer(plan, index, choice) {
  const now = [...(picks.get(plan.id) ?? [])];
  now[index] = choice;
  picks.set(plan.id, now);
}

/** Once approved, its picks go. @param {{ id: string }} plan the plan's item */
export const forgetPicks = plan => void picks.delete(plan.id);

/** "4 tasks, 2 at a time". @param {import('./teamstate.js').TeamRun} run */
function howMany(run) {
  const n = run.tasks.length;
  const atOnce = Math.min(run.team.buildersAtOnce, n);
  return `${n} task${n === 1 ? '' : 's'}${atOnce > 1 ? `, ${atOnce} at a time` : ''}`;
}

/** @param {import('./teamstate.js').RunTask} t */
const afterHtml = t => (t.after.length ? `<span class="tm-pafter">after ${t.after.map(n => `#${n}`).join(', ')}</span>` : '<span class="tm-pafter first">starts first</span>');

/** @param {string} label @param {string} [extra] */
const labHtml = (label, extra = '') => `<div class="tm-sum-lab">${label}${extra ? ` <span class="tm-plab-n">${extra}</span>` : ''}</div>`;

/** What Termilly knows of the run, as four boxes. @param {import('./teamstate.js').TeamRun} run */
function factsHtml(run) {
  const limit = run.team.costLimit > 0;
  const facts = [
    [TEAM_ICON, run.team.name, run.members.map(m => m.name).join(', ')],
    [ICONS.git, run.teamBranch, `from ${run.baseBranch}; your branch isn't touched`],
    [ICONS.tick, run.check || 'No check', run.check ? 'after each task is accepted' : 'the Reviewer checks each task'],
    [ICONS.info, limit ? `$${run.team.costLimit.toFixed(0)} limit` : 'No cost limit', limit ? 'it pauses there and asks you' : 'it runs until done'],
  ];
  return `<div class="tm-pfacts">${facts.map(([icon, big, small]) => `<div class="tm-stat">${iconHtml(icon)}<b>${escapeHtml(big)}</b><span>${escapeHtml(small)}</span></div>`).join('')}</div>`;
}

/** @param {import('./teamstate.js').RunTask} t */
const taskHtml = t => `<div class="tm-ptask"><div class="tm-ptask-head"><span class="tm-tnum">#${t.number}</span><b>${escapeHtml(t.title)}</b>${afterHtml(t)}
    <span class="tm-prole">${t.role === TEAM_ROLE.designer ? 'Designer' : 'Builder'}</span></div>
  ${t.details ? `<div class="tm-pdid">${escapeHtml(t.details)}</div>` : ''}
  ${t.doneWhen ? `<div class="tm-pdone">${iconHtml(ICONS.tick)}<span><b>Done when</b> ${escapeHtml(t.doneWhen)}</span></div>` : ''}
  ${t.files?.length ? `<div class="tm-pfiles">${iconHtml(ICONS.diff)}${escapeHtml(t.files.join(', '))}</div>` : ''}</div>`;

/**
 * The plan's questions, each with its choices (the one picked on) or a field for an answer.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ id: string }} plan the plan's item
 * @param {(key: string) => string} draftOf
 */
function questionsHtml(run, plan, draftOf) {
  const picked = picks.get(plan.id) ?? [];
  return (run.planQuestions ?? []).map((q, i) => {
    const answer = q.choices.length
      ? q.choices.map(c => `<button class="btn${picked[i] === c ? ' on' : ''}" data-tm="${PLAN_ACT.pick}" data-q="${i}" data-choice="${escapeHtml(c)}"${c === q.recommended ? ' title="Suggested"' : ''}>${escapeHtml(c)}</button>`).join('')
      : `<input class="field" data-tm-text="${escapeHtml(answerKey(plan.id, i))}" placeholder="Your answer" value="${escapeHtml(draftOf(answerKey(plan.id, i)))}">`;
    const suggested = q.recommended ? `<span class="tm-psug">Suggested: ${escapeHtml(q.recommended)}</span>` : '';
    return `<div class="tm-pq"><div class="tm-pq-text">${escapeHtml(q.question)}${suggested}</div><div class="tm-pq-answers">${answer}</div></div>`;
  }).join('');
}

/**
 * The plan written out, as the run's page shows it while it waits for you.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item the plan waiting on you
 * @param {(key: string) => string} draftOf what's typed in a field, by its key
 * @param {string | null} [from] the To do task it came from
 */
export function planViewHtml(run, item, draftOf, from = null) {
  const leftOut = run.planLeftOut ?? [];
  const id = escapeHtml(item.id);
  return `<div class="tm-plan"><div class="tm-plan-main">
    ${labHtml('The goal')}<div class="tm-sum-goal">${escapeHtml(run.goal)}</div>
    ${from ? `<div class="tm-pfrom">${iconHtml(ICONS.todo)}From To do: <b>${escapeHtml(from)}</b></div>` : ''}
    ${run.planNote ? `${labHtml('How the Orchestrator would do it')}<div class="tm-pappr">${escapeHtml(run.planNote)}</div>` : ''}
    ${factsHtml(run)}
    ${labHtml('The tasks', howMany(run))}${run.tasks.map(taskHtml).join('')}
    ${leftOut.length ? `${labHtml('Not in this plan')}<div class="tm-pout">${leftOut.map(o => `<div>${iconHtml(ICONS.cross)}${escapeHtml(o)}</div>`).join('')}</div>` : ''}
    ${run.planQuestions?.length ? `${labHtml('Asks you first')}${questionsHtml(run, item, draftOf)}` : ''}</div>
  <div class="tm-plan-foot"><span class="tm-reply"><input class="field" data-tm-text="${id}" placeholder="A change, or a question about the plan" value="${escapeHtml(draftOf(item.id))}">
    <button class="btn" data-tm="${TEAM_ACTION.aboutPlan}" data-item="${id}">Send</button></span>
    <button class="btn tm-abort" data-tm="${TEAM_ACTION.abort}">Abort</button><button class="btn primary" data-tm="${TEAM_ACTION.approve}">Approve the plan</button></div></div>`;
}

/**
 * The plan as the notification center's card shows it: enough to approve from there.
 * @param {import('./teamstate.js').TeamRun} run
 */
export function planCardHtml(run) {
  const limit = run.team.costLimit > 0 ? ` · up to $${run.team.costLimit.toFixed(0)}` : '';
  const first = run.planNote ? run.planNote.split(/(?<=\.)\s/)[0] : '';
  const things = (/** @type {number} */ n) => `${n} thing${n === 1 ? '' : 's'}`;
  const asks = run.planQuestions?.length ? `It asks you ${things(run.planQuestions.length)} first` : '';
  const out = run.planLeftOut?.length ? `${things(run.planLeftOut.length)} left out` : '';
  const more = [asks, out].filter(Boolean).join(' · ');
  return `<div class="tm-pcard"><div class="tm-pcard-sum">${escapeHtml(`${howMany(run)} · ${run.team.name}${limit}`)}</div>
    ${first ? `<div class="inbox-team-text">${escapeHtml(first)}</div>` : ''}
    <div class="tm-pcard-tasks">${run.tasks.map(t => `<div><span class="tm-tnum">#${t.number}</span><span>${escapeHtml(t.title)}${t.after.length ? ` <i>after ${t.after.map(n => `#${n}`).join(', ')}</i>` : ''}</span></div>`).join('')}</div>
    ${more ? `<div class="tm-pcard-more">${escapeHtml(more)}</div>` : ''}</div>`;
}
