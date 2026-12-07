// @ts-check
// Activity on a run's page while it builds: one short line per message, in plain words. The host writes the messages
// (C#: Teams/TeamEngine*.cs), so each of its texts is read here by kind, sender, receiver and the leading #number. A long
// one is never printed whole: its first line, then Show, which opens it in place.

import { escapeHtml } from './ui.js';
import { TEAM_PARTY, TEAM_MESSAGE, TEAM_ROLE } from './constants.js';
import { nameOf } from './teamviews.js';
import { activityAcceptHtml } from './teamaccept.js';
import { NOTHING, timeOf } from './teamactivity.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */
/** @typedef {import('./teamstate.js').TeamMessage} TeamMessage */
/**
 * What a message says in short. `lead` says what happened; `body` is the member's own words, if any; `folded` keeps even
 * the body's first line out of sight (the goal); `joint` stands before the body (a colon unless said).
 * @typedef {{ who: string, lead: string, task?: string, rest?: string, body?: string, folded?: boolean, joint?: string }} Said
 */

/** The click that opens or closes a long message (its data-key says which). */
export const ACTIVITY_LINE_CLICK = 'activityShow';
/** How much of a message's first line a line prints. */
export const FIRST_LINE_MAX = 90;

const TASK_TEXT = /^#(\d+): ([\s\S]*)$/;
const PLAN_SENT = /^Plan: (\d+) tasks$/;
const DONE = /^#(\d+) done, \S+$/;
const FAILED = /^#(\d+) failed: ([\s\S]*)$/;
const PLAN_APPROVED = /^Plan approved(?:\. ([\s\S]*))?$/;
const STARTED = /^#(\d+) ([\s\S]*)$/;
const APPROVED = /^#(\d+) approved$/;
const REVIEW_ASKED = /^Review #(\d+)$/;
const ACCEPTED = /^#(\d+) accepted( by itself)?$/;
const TAKEN_OUT = /^#(\d+) taken back out of the team branch$/;
const FOLDER_KEPT = /^[\s\S]+ is kept: it has files that aren't committed\./;

/** @type {Map<string, Set<string>>} The long messages opened, by run. */
const opened = new Map();

/**
 * The messages as last drawn, by run, each with the number it got then.
 * @type {Map<string, { seen: string[], numbers: number[], next: number }>}
 */
const drawn = new Map();

/**
 * Each message with its key: a number it keeps for as long as the run has it. The host sends the messages anew each
 * time, but only ever adds at the end and drops the oldest, so what was drawn before is found again by its place.
 * @param {TeamRun} run
 */
function keyed(run) {
  const last = drawn.get(run.id) ?? { seen: [], numbers: [], next: 0 };
  const seen = run.messages.map(m => JSON.stringify([m.at, m.from, m.to, m.kind, m.text]));
  let dropped = 0;
  while (!last.seen.slice(dropped).every((was, i) => was === seen[i])) dropped++;
  const numbers = last.numbers.slice(dropped);
  let { next } = last;
  while (numbers.length < seen.length) numbers.push(next++);
  drawn.set(run.id, { seen, numbers, next });
  return run.messages.map((m, i) => ({ m, key: String(numbers[i]) }));
}

/** Opens a long message, or closes it again. @param {string} run @param {string} key */
export function toggleActivityLine(run, key) {
  const open = opened.get(run) ?? new Set();
  if (!open.delete(key)) open.add(key);
  opened.set(run, open);
}

/** @typedef {(run: TeamRun, m: TeamMessage, who: string) => Said | null} Reader */

/** @type {Reader} */
function readTask(run, m, who) {
  if (m.from === TEAM_PARTY.you) return { who, lead: 'gave the goal', body: m.text, folded: true };
  const started = STARTED.exec(m.text);
  return started && { who: nameOf(run, m.to), lead: 'started', task: started[1], body: started[2], joint: ' ' };
}

/** @param {TeamRun} run @param {string} id */
const isOrchestrator = (run, id) => run.members.some(x => x.id === id && x.role === TEAM_ROLE.orchestrator);

/** The Orchestrator reports its plan and its summing up, both to you. @type {Reader} */
function readOrchestratorReport(run, m, who) {
  if (m.to !== TEAM_PARTY.you) return null;
  const plan = PLAN_SENT.exec(m.text);
  if (plan) return { who, lead: `sent the plan: ${plan[1]} task${plan[1] === '1' ? '' : 's'}` };
  return { who, lead: 'summed up the run', body: m.text };
}

/** @type {Reader} */
function readReport(run, m, who) {
  if (isOrchestrator(run, m.from)) return readOrchestratorReport(run, m, who);
  const done = m.to !== TEAM_PARTY.you && DONE.exec(m.text);
  if (done) return { who, lead: 'reported', task: done[1] };
  const failed = FAILED.exec(m.text);
  return failed && { who, lead: 'failed', task: failed[1], body: failed[2] };
}

/** @type {Reader} */
function readQuestion(run, m, who) {
  const asked = TASK_TEXT.exec(m.text);
  if (!asked) return null;
  const passed = isOrchestrator(run, m.from);
  return { who, lead: passed ? 'passed you a question on' : 'asked about', task: asked[1], body: asked[2] };
}

/** @type {Reader} */
function readAnswer(run, m, who) {
  const approved = PLAN_APPROVED.exec(m.text);
  if (approved && m.from === TEAM_PARTY.you) return { who, lead: 'approved the plan', body: approved[1] };
  const answered = TASK_TEXT.exec(m.text);
  return answered && { who, lead: 'answered', task: answered[1], body: answered[2] };
}

/** @type {Reader} */
function readReview(run, m, who) {
  const approved = APPROVED.exec(m.text);
  if (approved) return { who, lead: 'approved', task: approved[1] };
  const asked = REVIEW_ASKED.exec(m.text);
  return asked && { who: nameOf(run, m.to), lead: 'started reviewing', task: asked[1] };
}

/** @type {Reader} */
function readSendBack(run, m, who) {
  const back = TASK_TEXT.exec(m.text);
  if (!back) return null;
  // Termilly to you: nobody to send it back to, it waits for you.
  if (m.from === TEAM_PARTY.termilly && m.to === TEAM_PARTY.you) return { who, lead: "couldn't accept", task: back[1], body: back[2] };
  return { who, lead: 'sent', task: back[1], rest: ' back', body: back[2] };
}

/** @type {Reader} */
function readLanded(run, m, who) {
  const accepted = ACCEPTED.exec(m.text);
  return accepted && { who, lead: 'accepted', task: accepted[1], rest: accepted[2] };
}

/** @type {Reader} */
function readNote(run, m, who) {
  if (m.from === TEAM_PARTY.termilly) {
    return FOLDER_KEPT.test(m.text) ? { who, lead: "kept a task's folder with uncommitted files", body: m.text, folded: true } : null;
  }
  if (m.from === TEAM_PARTY.you) {
    const out = m.to === TEAM_PARTY.termilly && TAKEN_OUT.exec(m.text);
    if (out) return { who, lead: 'took', task: out[1], rest: ' back out of the team branch' };
    return { who, lead: 'wrote about the plan', body: m.text };
  }
  return { who, lead: `to ${nameOf(run, m.to)}`, body: m.text };
}

/** @type {Readonly<Record<string, Reader>>} */
const READERS = Object.freeze({
  [TEAM_MESSAGE.task]: readTask,
  [TEAM_MESSAGE.report]: readReport,
  [TEAM_MESSAGE.question]: readQuestion,
  [TEAM_MESSAGE.answer]: readAnswer,
  [TEAM_MESSAGE.review]: readReview,
  [TEAM_MESSAGE.sendBack]: readSendBack,
  [TEAM_MESSAGE.landed]: readLanded,
  [TEAM_MESSAGE.note]: readNote,
});

/** @param {TeamRun} run @param {TeamMessage} m @returns {Said} */
function saidBy(run, m) {
  const who = nameOf(run, m.from);
  return (Object.hasOwn(READERS, m.kind) ? READERS[m.kind](run, m, who) : null) ?? { who, lead: '', body: m.text };
}

/** A message's first line, cut when it's too long to print, and whether that's all of it. @param {string} text */
function firstLine(text) {
  const whole = text.trim();
  const line = whole.split('\n', 1)[0].trim();
  const cut = line.length > FIRST_LINE_MAX ? `${line.slice(0, FIRST_LINE_MAX).trimEnd()}…` : line;
  return { cut, all: cut === whole };
}

/**
 * A line's words, without the body.
 * @param {Said} said
 * @param {(who: string) => string} name
 */
const headHtml = ({ who, lead, task, rest }, name) => `${name(escapeHtml(who))}${lead ? ` ${escapeHtml(lead)}` : ''}${task ? ` <span class="tm-tnum">#${task}</span>` : ''}${rest ? escapeHtml(rest) : ''}`;

/** The body as the line prints it while closed. @param {Said} said */
const shortBody = ({ body, folded, joint = ': ' }) => body && !folded ? `${joint}${escapeHtml(firstLine(body).cut)}` : '';

/** @param {TeamRun} run @param {TeamMessage} m @param {string} key */
function lineHtml(run, m, key) {
  const said = saidBy(run, m);
  const long = !!said.body && (!!said.folded || !firstLine(said.body).all);
  const open = long && !!opened.get(run.id)?.has(key);
  const toggle = long ? ` <button class="link-btn" data-tm="${ACTIVITY_LINE_CLICK}" data-key="${escapeHtml(key)}" aria-expanded="${open}">${open ? 'Hide' : 'Show'}</button>` : '';
  const full = open ? `<span class="tm-act-full">${escapeHtml(said.body ?? '')}</span>` : '';
  return `<div class="tm-act${m.to === TEAM_PARTY.you ? ' you' : ''}"><time>${timeOf(m.at)}</time>
    <span>${headHtml(said, who => `<b>${who}</b>`)}${open ? '' : shortBody(said)}${activityAcceptHtml(run, m)}${toggle}${full}</span></div>`;
}

/** Every message the run keeps as a short line, the newest last. @param {TeamRun} run */
export const shortActivityHtml = run => keyed(run).map(({ m, key }) => lineHtml(run, m, key)).join('') || NOTHING;

/** The newest event in one line without buttons, for Activity folded; empty before anything was said. @param {TeamRun} run */
export function newestActivityHtml(run) {
  const m = run.messages.at(-1);
  if (!m) return '';
  const said = saidBy(run, m);
  return `<time>${timeOf(m.at)}</time>${headHtml(said, who => who)}${shortBody(said)}`;
}
