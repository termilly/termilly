// @ts-check
// Ready to accept (research/mockups/team-pages, part 3 A): the card over a run's Map for each task that waits for you
// (what it changed, who built and approved it, its files, what Accept does), the Auto accept switch, and the line each
// task accepted by itself leaves. The notification center's card (js/teaminbox.js) says the same in short.

import { escapeHtml, ICONS } from './ui.js';
import { TEAM_ACTION, TEAM_INBOX, TEAM_TASK_STATE, RUN_STATE } from './constants.js';
import { iconHtml } from './teamviews.js';
import { asksOf, isAccepting } from './teamstate.js';
import { countOf } from './teamshort.js';
import { andList, approversOf } from './teamwho.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */
/** @typedef {import('./teamstate.js').RunTask} RunTask */
/** @typedef {import('./teamstate.js').ChangeCount} ChangeCount */

/** Clicks here the page does itself: a task's changes in the Git window, and the field for Send back. */
export const ACCEPT_ACT = Object.freeze({ changes: 'viewChanges', writeBack: 'writeBack' });
export const VIEW_CHANGES = 'View changes';
const SOMETHING = 'Something needs you';
const NO_REVIEWER = 'No Reviewer in this team';
/** The states a run builds in. @type {readonly string[]} */
const BUILDS = [RUN_STATE.running, RUN_STATE.paused];

/** "the Reviewer and Security", a specialist by its name alone; empty when nobody reviews it. @param {TeamRun} run @param {RunTask} t */
export const reviewersText = (run, t) => andList(approversOf(run, t).map(a => (a.specialist ? a.name : `the ${a.name}`)));

/** @param {TeamRun} run @param {RunTask} t */
const approvedByText = (run, t) => (approversOf(run, t).length ? `approved by ${reviewersText(run, t)}` : '');

/** "4 files, +239 −2", the files and the lines joined as asked. @param {ChangeCount} c @param {string} [between] */
export const changesText = (c, between = ', ') => `${countOf(c.files, 'file')}${between}+${c.added} −${c.removed}`;

/** The task an ask is about. @param {TeamRun} run @param {{ task: number | null }} item */
export const taskOf = (run, item) => run.tasks.find(t => t.number === item.task) ?? null;

/** Whether the run has an Auto accept to turn on: it builds, and its team asks before accepting. @param {TeamRun} run */
export const canAutoAccept = run => BUILDS.includes(run.state) && !run.summary && !!run.team.asks?.land;

/**
 * The Auto accept switch; a click does the other one.
 * @param {TeamRun} run
 * @param {{ label: string, cls: string, act: (action: string) => string }} look act: the click's attributes where it is
 */
export const autoAcceptHtml = (run, { label, cls, act }) => (canAutoAccept(run)
  ? `<button class="tm-check-line ${cls}" aria-label="${label}" title="${label}" role="switch" aria-checked="${!!run.autoAccept}" ${act(run.autoAccept ? TEAM_ACTION.noAutoAccept : TEAM_ACTION.autoAccept)}><span class="switch"><span></span></span><span class="tm-auto-label">${label}</span></button>` : '');

/** What your card on the Map says needs you. @param {TeamRun} run */
export function youText(run) {
  const asks = asksOf(run);
  return asks.length && asks.every(i => i.kind === TEAM_INBOX.land) ? `Accept ${asks.map(i => `#${i.task}`).join(', ')}` : SOMETHING;
}

/**
 * An Accept button's look: its label, or while the host is at it a spinner in the label's place (which keeps the
 * button's width), and no more clicks.
 * @param {import('./teamstate.js').InboxItem} item
 * @param {string} label
 */
export const acceptLook = (item, label) => (isAccepting(item.id)
  ? { cls: ' primary busy', attrs: ` disabled aria-busy="true" aria-label="${label}"`, inside: `<span class="btn-label">${label}</span><span class="activity spin"></span>` }
  : { cls: ' primary', attrs: '', inside: label });

/** @param {number} rounds how many times the Reviewer sent it back */
const roundsText = rounds => (rounds ? `, after ${rounds === 1 ? 'one round' : `${rounds} rounds`} of notes` : '');

/** Why a task didn't go in, its first line (a check's output follows it). @param {string} why */
const notInText = why => `It didn't go in: ${why.split('\n')[0]}`;

/** Who built it, what the Reviewer said, the check. @param {TeamRun} run @param {RunTask} t */
function factsHtml(run, t) {
  const builder = t.builtBy ?? run.members.find(m => m.id === t.member)?.name;
  const built = builder ? `<span>${iconHtml(ICONS.git)}<span>Built by <b>${escapeHtml(builder)}</b>${t.work?.commits ? ` in ${countOf(t.work.commits, 'commit')}` : ''}</span></span>` : '';
  const approvers = approversOf(run, t).map(a => `<b>${escapeHtml(a.name)}</b>`);
  const reviewed = approvers.length ? `<span class="ok">${iconHtml(ICONS.tick)}<span>${andList(approvers)} approved${roundsText(t.reviewRounds ?? 0)}</span></span>` : `<span>${iconHtml(ICONS.info)}${NO_REVIEWER}</span>`;
  // The check runs on the merge: there's no result before you accept.
  const check = `<span>${iconHtml(ICONS.tick)}<span>${run.check ? `<b>${escapeHtml(run.check)}</b> runs when you accept` : 'No check set'}</span></span>`;
  return `<div class="tm-acc-facts">${built}${reviewed}${check}</div>`;
}

/** @param {import('./teamstate.js').TaskWork | null | undefined} work */
function filesHtml(work) {
  if (!work?.files.length) return '';
  const rows = work.files.map(f => `<div class="tm-acc-file">${iconHtml(ICONS.diff)}<span class="tm-acc-name" title="${escapeHtml(f.path)}">${escapeHtml(f.path)}</span><span class="tm-acc-add">+${f.added}</span>${f.removed ? `<span class="tm-acc-del">−${f.removed}</span>` : ''}</div>`).join('');
  const more = work.total.files - work.files.length;
  return `<div class="tm-acc-files"><div class="tm-acc-sub">${changesText(work.total, ' · ')}</div>${rows}${more > 0 ? `<div class="tm-acc-more">and ${countOf(more, 'more file')}</div>` : ''}</div>`;
}

/**
 * A task that waits for you to accept it.
 * @param {TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 * @param {string | null} back what's typed for Send back; null while its field is closed
 */
export function acceptCardHtml(run, item, back) {
  const t = taskOf(run, item);
  if (!t) return '';
  const id = escapeHtml(item.id);
  const act = (/** @type {string} */ what, /** @type {string} */ label, cls = '', attrs = '') => `<button class="btn${cls}" data-tm="${what}" data-task="${t.number}" data-item="${id}"${attrs}>${label}</button>`;
  const accept = acceptLook(item, `Accept #${t.number}`);
  // Being accepted, it can't be sent back.
  const off = isAccepting(item.id) ? ' disabled' : '';
  const field = back === null ? '' : `<div class="tm-reply tm-acc-back"><input class="field" data-tm-text="${id}" placeholder="What should change" value="${escapeHtml(back)}">${act(TEAM_ACTION.sendBack, 'Send', '', off)}</div>`;
  return `<div class="tm-accept"><div class="tm-acc-head"><span class="tm-acc-k">Ready to accept</span><span class="tm-tnum">#${t.number}</span><b>${escapeHtml(t.title)}</b></div>
    ${t.summary ? `<div class="tm-acc-what" title="${escapeHtml(t.summary)}">${escapeHtml(t.summary)}</div>` : ''}
    ${t.notByItself ? `<div class="tm-acc-not">${escapeHtml(notInText(t.notByItself))}</div>${t.brokeCheck ? `<div class="tm-acc-broke">The check passed before #${t.number}, so #${t.number} broke it.</div>` : ''}` : ''}
    ${factsHtml(run, t)}${filesHtml(t.work)}
    <div class="tm-acc-means">Accepting merges #${t.number} into <b>${escapeHtml(run.teamBranch)}</b>. Nothing is pushed, and your branch isn't touched until you finish the run.</div>
    <div class="tm-acc-foot">${field}<span class="tm-acc-btns">${act(ACCEPT_ACT.changes, VIEW_CHANGES)}${act(ACCEPT_ACT.writeBack, 'Send back', '', off)}${act(TEAM_ACTION.land, accept.inside, accept.cls, accept.attrs)}</span></div></div>`;
}

/** The same in one line, for the notification center; why it didn't go in comes first. @param {TeamRun} run @param {RunTask} t */
export function acceptShort(run, t) {
  const approvers = andList(approversOf(run, t).map(a => a.name));
  const builtBy = t.who ? `Built by ${t.builtBy ?? t.who}` : '';
  return [t.notByItself ? notInText(t.notByItself) : '', builtBy, approvers ? `${approvers} approved` : NO_REVIEWER, t.work ? changesText(t.work.total) : '', 'merges into the team branch'].filter(Boolean).join(' · ');
}

/** Whether an accept can be undone: the last one in, with nothing on its way in after it. @param {TeamRun} run @param {RunTask} t */
export const canUndo = (run, t) => BUILDS.includes(run.state) && !run.resolve && !!t.merge && run.accepted?.at(-1) === t.number
  && !run.tasks.some(x => x.state === TEAM_TASK_STATE.landing);

/** What's known of a task accepted by itself, after its number. @param {TeamRun} run @param {RunTask} t */
const byItselfText = (run, t) => [approvedByText(run, t), t.changes ? changesText(t.changes) : ''].filter(Boolean).map(x => ` · ${escapeHtml(x)}`).join('');

/** @param {TeamRun} run @param {RunTask} t */
const byItselfButtons = (run, t) => `<button class="link-btn" data-tm="${ACCEPT_ACT.changes}" data-task="${t.number}">${VIEW_CHANGES}</button>`
  + (canUndo(run, t) ? `<button class="link-btn" data-tm="${TEAM_ACTION.undoAccept}" data-task="${t.number}">Undo</button>` : '');

/** A line for each task Auto accept took in, the newest first. @param {TeamRun} run */
export function acceptedLinesHtml(run) {
  const order = (/** @type {RunTask} */ t) => run.accepted?.lastIndexOf(t.number) ?? -1;
  const tasks = run.tasks.filter(t => t.acceptedByItself && t.state === TEAM_TASK_STATE.landed).sort((a, b) => order(b) - order(a));
  if (!tasks.length) return '';
  return `<div class="tm-accepted-list">${tasks.map(t => `<div class="tm-accepted">${iconHtml(ICONS.tick)}<span><b>#${t.number} accepted by itself</b>${byItselfText(run, t)}</span>${byItselfButtons(run, t)}</div>`).join('')}</div>`;
}

/**
 * The same for Activity, after the message's own words: only on the last one about the task, while it's still in.
 * @param {TeamRun} run
 * @param {import('./teamstate.js').TeamMessage} m
 */
export function activityAcceptHtml(run, m) {
  const t = m.task ? taskOf(run, { task: m.task }) : null;
  if (!t?.acceptedByItself || t.state !== TEAM_TASK_STATE.landed || run.messages.findLast(x => x.task === t.number) !== m) return '';
  return `${byItselfText(run, t)} <span class="tm-act-links">${byItselfButtons(run, t)}</span>`;
}
