// @ts-check
// The plan before a run starts (research/mockups/team-plan, 2A): while it waits for you, the run's page shows it in
// place of the Map (js/teamrun.js): the goal and how the Orchestrator would do it, each in short with the whole text in
// a box (js/teamshort.js), what Termilly knows (branch,
// check, cost limit), each task with Done when and its files, and what's left out. Its questions for you, a change to
// send, Abort and Approve the plan (js/teamplanact.js) are in a box that stays at the bottom, however long the plan is. The notification center's card (js/teaminbox.js) is the
// short form. Once the run is on, the same plan shows read-only (Show the plan, js/teamgoalrow.js).

import { escapeHtml, ICONS } from './ui.js';
import { TEAM_ACTION, TEAM_ROLE } from './constants.js';
import { agentBadge, iconHtml } from './teamviews.js';
import { foldHtml, goalBesidesTitle, goalInShortHtml, shortApproach, paragraphsOf, FOLD } from './teamshort.js';
import { afterText, doerOf, teamMember } from './teamwho.js';
import { sharedFilesHtml, sharedShort, taskFilesHtml } from './teamshared.js';
import { asksAboutCheck, checkFact, checkQuestionHtml } from './teamcheck.js';

/** Clicks in the plan the page keeps itself: a choice picked for one of its questions. */
export const PLAN_ACT = Object.freeze({ pick: 'planPick', fromTodo: 'fromTodo' });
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
const afterHtml = t => (t.after.length ? `<span class="tm-pafter">${afterText(t)}</span>` : '<span class="tm-pafter first">starts first</span>');

/** @param {string} label @param {string} [extra] */
const labHtml = (label, extra = '') => `<div class="tm-sum-lab page-cap">${label}${extra ? ` <span class="tm-plab-n">${extra}</span>` : ''}</div>`;

/** What Termilly knows of the run, in one line; its team is in the page's head. @param {import('./teamstate.js').TeamRun} run */
function factsHtml(run) {
  const limit = run.team.costLimit > 0;
  const check = checkFact(run);
  const fact = (/** @type {string} */ icon, /** @type {string} */ what, /** @type {string} */ more, look = '') =>
    `<span>${iconHtml(icon)}<span>${escapeHtml(what)}<span${look ? ` class="${look}"` : ''}>${escapeHtml(more)}</span></span></span>`;
  return `<div class="tm-pfacts">${fact(ICONS.git, run.teamBranch, ` from ${run.baseBranch}`)}
    ${fact(ICONS.tick, run.check || 'No check', `${run.check ? ' ' : ', '}${check.text}`, check.look)}
    ${limit ? fact(ICONS.info, `$${run.team.costLimit.toFixed(0)} limit`, ', it pauses there and asks you') : fact(ICONS.info, 'No cost limit', ', it runs until done')}</div>`;
}

/** A task's Done when and the files it expects. @param {import('./teamstate.js').TeamRun} run @param {import('./teamstate.js').RunTask} t */
const doneAndFilesHtml = (run, t) => `${t.doneWhen ? `<div class="tm-pdone">${iconHtml(ICONS.tick)}<span><b>Done when</b> ${escapeHtml(t.doneWhen)}</span></div>` : ''}
  ${t.files?.length ? `<div class="tm-pfiles">${iconHtml(ICONS.diff)}${taskFilesHtml(run, t)}</div>` : ''}`;

/** Who does it, with its agent's badge. @param {import('./teamstate.js').TeamRun} run @param {import('./teamstate.js').RunTask} t */
function doerHtml(run, t) {
  const doer = doerOf(run, t);
  return `<span class="tm-prole">${doer.agents.map(a => agentBadge(a)).join('')}${escapeHtml(doer.name)}</span>`;
}

/** @param {import('./teamstate.js').TeamRun} run @param {import('./teamstate.js').RunTask} t */
const taskHtml = (run, t) => `<div class="tm-ptask"><div class="tm-ptask-head"><span class="tm-tnum">#${t.number}</span><b>${escapeHtml(t.title)}</b>${afterHtml(t)}
    ${doerHtml(run, t)}</div>
  ${t.details ? `<div class="tm-pdid">${escapeHtml(t.details)}</div>` : ''}
  ${doneAndFilesHtml(run, t)}</div>`;

/** How the Orchestrator would do it, in two sentences, then all of it in a closed box. @param {import('./teamstate.js').TeamRun} run */
function approachHtml(run) {
  const note = run.planNote.trim();
  const short = shortApproach(run);
  if (!short) return '';
  const whole = !note || note === short ? '' : foldHtml(run.id, { fold: FOLD.approach, label: 'The whole approach', size: paragraphsOf(note), text: note });
  return `${labHtml('How the Orchestrator would do it')}<div class="tm-short">${escapeHtml(short)}</div>${whole}`;
}

/** Text compared without its spacing: the host may put a task's title and description on one line. @param {string} s */
const flat = s => s.replace(/\s+/g, ' ').trim();

/**
 * Whether the plan is one task that is the goal itself, as the host makes it when there's nothing to split: named for
 * the run, and its text the goal.
 * @param {import('./teamstate.js').TeamRun} run
 */
function wholeGoalTask(run) {
  if (run.tasks.length !== 1) return false;
  const [t] = run.tasks;
  const details = flat(t.details);
  return t.title === run.name && (details === flat(run.goal) || details === flat(goalBesidesTitle(run)));
}

/**
 * Who the one task goes to, as the host gives it: a design to the Designer when the team has one, else a builder. Only a
 * builder's work goes to the Reviewer. The sentence starts with who does it, whose agent's badge goes before it.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunTask} t
 */
function whoDoesIt(run, t) {
  const design = t.role === TEAM_ROLE.designer && !!teamMember(run, TEAM_ROLE.designer);
  const member = t.who ? run.members.find(m => m.specialist && m.name === t.who) : teamMember(run, design ? TEAM_ROLE.designer : TEAM_ROLE.builder);
  const doer = t.who ?? member?.name ?? 'A builder';
  const reviewer = t.role === TEAM_ROLE.designer ? null : teamMember(run, TEAM_ROLE.reviewer);
  return { agent: member?.agent, text: `${doer} builds it in one go${reviewer ? `, then the ${reviewer.name} checks it` : ''}.` };
}

/** That one task in a line: who builds it and who checks it, with its Done when and files. @param {import('./teamstate.js').TeamRun} run */
function oneTaskHtml(run) {
  const who = whoDoesIt(run, run.tasks[0]);
  return `<div class="tm-pone">${iconHtml(ICONS.tick)}<div><b>One task: the goal as written</b><div class="tm-pone-who">${who.agent ? `${agentBadge(who.agent)} ` : ''}${escapeHtml(who.text)}</div>
    ${doneAndFilesHtml(run, run.tasks[0])}</div></div>`;
}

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

/** From To do: a link to its list, or only words where there's no To do panel. @param {boolean} link */
const fromHtml = link => (link
  ? `<button class="tm-pfrom tm-pfrom-link" data-tm="${PLAN_ACT.fromTodo}" title="Show the task in To do">${iconHtml(ICONS.todoSmall)}From To do</button>`
  : `<div class="tm-pfrom">${iconHtml(ICONS.todoSmall)}From To do</div>`);

/**
 * The plan's parts, in one column to read, and what's around them.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ link: boolean } | null} from
 * @param {{ top?: string, shared?: string, end?: string, foot?: string }} around top and end: what the column starts and
 *   ends with; shared: what stands above the tasks about files they share; foot: the box under it, which stays in view
 */
function sheetHtml(run, from, { top = '', shared = '', end = '', foot = '' }) {
  const leftOut = run.planLeftOut ?? [];
  return `<div class="tm-plan"><div class="tm-plan-main"><div class="tm-doc">${top}
    ${labHtml('Goal')}${goalInShortHtml(run)}
    ${from ? fromHtml(from.link) : ''}
    ${approachHtml(run)}
    ${factsHtml(run)}
    ${labHtml('Tasks', howMany(run))}${shared}${wholeGoalTask(run) ? oneTaskHtml(run) : run.tasks.map(t => taskHtml(run, t)).join('')}
    ${leftOut.length ? `${labHtml('Not in this plan')}<div class="tm-pout">${leftOut.map(o => `<div>${iconHtml(ICONS.cross)}${escapeHtml(o)}</div>`).join('')}</div>` : ''}
    ${end}</div></div>${foot}</div>`;
}

/**
 * The plan written out, as the run's page shows it while it waits for you.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item the plan waiting on you
 * @param {(key: string) => string} draftOf what's typed in a field, by its key
 * @param {{ link: boolean } | null} [from] it came from a To do task; link: the To do panel is here to open it in
 */
export function planViewHtml(run, item, draftOf, from = null) {
  return sheetHtml(run, from, { shared: sharedFilesHtml(run, hasOrchestrator(run)), foot: footHtml(run, item, draftOf) });
}

/** The questions with the answers you gave. @param {import('./teamstate.js').TeamRun} run */
const answeredHtml = run => [...(run.planQuestions ?? []), ...(run.startCheck?.choice ? [{ question: `The check already failed on ${run.baseBranch}.`, answer: run.startCheck.choice }] : [])]
  .map(q => `<div class="tm-panswered"><div>${escapeHtml(q.question)}</div><b>${escapeHtml(q.answer ?? 'No answer')}</b></div>`).join('');

/**
 * The approved plan to read: nothing to do in it but go back.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ view: string, label: string }} back the view it was opened from
 * @param {boolean} [fromTodo] it came from a To do task: said in words, with nothing to open
 */
export function planReadHtml(run, back, fromTodo = false) {
  const answered = answeredHtml(run);
  return sheetHtml(run, fromTodo ? { link: false } : null, {
    top: `<button class="link-btn tm-plan-back" data-tm="${back.view}">Back to the ${back.label}</button>`,
    end: answered && `${labHtml('Asks you first')}${answered}`,
  });
}

/**
 * Whether the run has an Orchestrator to take a change to the plan: a team without one (Quick fix) has the goal as its
 * one task, and only Abort or Approve.
 * @param {import('./teamstate.js').TeamRun} run
 */
export const hasOrchestrator = run => run.members.some(m => m.role === TEAM_ROLE.orchestrator);

/** The field for a change to the plan. @param {string} id the plan's item, escaped @param {string} draft escaped @param {string} hint */
const changeInputHtml = (id, draft, hint) => `<input class="field" data-tm-text="${id}" placeholder="${hint}" value="${draft}">`;
/** Sends what's typed in it. @param {string} id the plan's item, escaped */
const sendChangeHtml = id => `<button class="btn" data-tm="${TEAM_ACTION.aboutPlan}" data-item="${id}">Send</button>`;

/**
 * The field for a change to the plan, with its Send.
 * @param {string} id the plan's item, escaped
 * @param {string} draft what's typed in the field, escaped
 * @param {string} hint the field's placeholder
 */
export const changeFieldHtml = (id, draft, hint) => `<span class="tm-reply">${changeInputHtml(id, draft, hint)}
    ${sendChangeHtml(id)}</span>`;

/**
 * What you answer the plan with, in one box at the page's bottom: its questions, a change to send (only with an
 * Orchestrator to send it to), Abort and Approve the plan.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ id: string }} plan the plan's item
 * @param {(key: string) => string} draftOf
 */
function footHtml(run, plan, draftOf) {
  const id = escapeHtml(plan.id);
  const asks = questionsHtml(run, plan, draftOf) + checkQuestionHtml(run, plan);
  const change = hasOrchestrator(run);
  return `<div class="tm-plan-foot">${asks ? `<div class="tm-plan-asks" role="group" aria-label="Asks you first">${asks}</div>` : ''}${change ? changeInputHtml(id, escapeHtml(draftOf(plan.id)), 'A change, or a question about the plan') : ''}
    <div class="tm-plan-acts"><button class="btn tm-abort" data-tm="${TEAM_ACTION.abort}">Abort</button>${change ? sendChangeHtml(id) : ''}<button class="btn primary" data-tm="${TEAM_ACTION.approve}">Approve the plan</button></div></div>`;
}

/** The plan's tasks as rows, for the card over the run's Map and Line. @param {import('./teamstate.js').TeamRun} run */
export const planRowsHtml = run => run.tasks.map(t => `<div class="tm-plan-task"><span class="tm-tnum">#${t.number}</span><span class="tm-plan-title">${escapeHtml(t.title)}</span>${t.after.length ? `<span class="tm-task-after">${afterText(t)}</span>` : ''}${doerHtml(run, t)}</div>`).join('');

/**
 * The plan as the notification center's card shows it: in short, so a long plan takes no more room; its tasks unfold
 * under the first line.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ id: string }} plan the plan's item
 * @param {boolean} open its tasks show
 */
export function planCardHtml(run, plan, open) {
  const limit = run.team.costLimit > 0 ? ` · up to $${run.team.costLimit.toFixed(0)}` : '';
  const first = run.planNote ? run.planNote.split(/(?<=\.)\s/)[0] : '';
  const asks = (run.planQuestions?.length ?? 0) + (asksAboutCheck(run) ? 1 : 0);
  const s = asks === 1 ? '' : 's';
  const id = escapeHtml(plan.id);
  const shared = sharedShort(run);
  return `<div class="tm-pcard"><button class="tm-pcard-fold" data-plan-tasks="${id}" data-f="plan-tasks-${id}" aria-expanded="${open}">${open ? ICONS.chevronDown : ICONS.chevronRight}<span>Plan ready: ${howMany(run)} <span class="tm-pcard-team">${escapeHtml(`· ${run.team.name}${limit}`)}</span></span></button>
    ${open ? `<div class="tm-pcard-tasks">${run.tasks.map(t => `<div title="${escapeHtml(t.title)}"><span class="tm-tnum">#${t.number}</span><span class="tm-pcard-title">${escapeHtml(t.title)}</span><span class="tm-prole">${escapeHtml(doerOf(run, t).name)}</span></div>`).join('')}</div>` : ''}
    ${first ? `<div class="tm-pcard-says">${escapeHtml(first)}</div>` : ''}
    ${asks ? `<div class="tm-pcard-asks">${asks} question${s}. Approve takes the suggested answer${s}.</div>` : ''}
    ${shared ? `<div class="tm-pcard-asks">${shared}</div>` : ''}</div>`;
}
