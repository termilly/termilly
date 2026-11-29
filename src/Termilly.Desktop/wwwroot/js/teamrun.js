// @ts-check
// A run in the Teams window: its header (state, cost, Pause, Close for now), what waits on you (the plan, questions,
// Land, closing the goal), the Map or the Line, and the members' terminals that are shown. Its members, with Show and
// Hide for their terminals, are listed under the run in the rail (membersHtml).

import { escapeHtml, ICONS } from './ui.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_INBOX, TEAM_ACTION, RUN_STATE, MEMBER_STATE } from './constants.js';
import { teamAction } from './teamstate.js';
import { drawMap, drawLine, agentBadge, nameOf, stateWord, iconHtml, DOING, TEAM_ICON } from './teamviews.js';
import { showMember, memberTab, lendTerminals } from './teamterminals.js';

/** The two views, as the run header's switch picks them. */
export const RUN_VIEW = Object.freeze({ map: 'map', line: 'line' });
/** How each run state reads in its header. @type {Readonly<Record<string, string>>} */
const STATE_WORD = Object.freeze({
  [RUN_STATE.planning]: 'Planning', [RUN_STATE.planReady]: 'Plan waits for you', [RUN_STATE.running]: 'Building',
  [RUN_STATE.paused]: 'Paused', [RUN_STATE.closed]: 'Closed for now', [RUN_STATE.done]: 'Done',
});

/** Replies being typed, by the item they answer: a redraw puts them back. @type {Map<string, string>} */
const drafts = new Map();

/**
 * Keeps a reply as it's typed.
 * @param {HTMLElement} target
 */
export function keepDraft(target) {
  const item = target.dataset.tmText;
  if (item) drafts.set(item, /** @type {HTMLInputElement} */ (target).value);
}

/** What the run view keeps between draws: its parts (the terminals' place stays, with them in it), and what it drew. */
const view = {
  /** @type {string | null} */ run: null,
  /** @type {Record<string, HTMLElement>} */ parts: {},
  seen: 0,
  /** @type {string} */ mode: RUN_VIEW.map,
};

/**
 * Builds the run view's parts in `main`, once per run shown; the terminals' place is made once and kept.
 * @param {HTMLElement} main
 * @param {string} run
 */
function parts(main, run) {
  if (view.run === run && main.contains(view.parts.terms)) return view.parts;
  main.innerHTML = `<div class="tm-head tm-card"></div><div class="tm-asks"></div><div class="tm-viewcard tm-card"><div class="tm-viewbar"></div><div class="tm-view"></div></div>
    <div class="tm-terms"><div class="tm-terms-empty">No terminals shown. Show a member's from the list on the left: they run either way.</div></div>`;
  const pick = (/** @type {string} */ c) => /** @type {HTMLElement} */ (main.querySelector(`.${c}`));
  view.parts = { head: pick('tm-head'), asks: pick('tm-asks'), viewbar: pick('tm-viewbar'), view: pick('tm-view'), terms: pick('tm-terms') };
  view.run = run;
  view.seen = Number.MAX_SAFE_INTEGER; // the messages already there don't travel again
  lendTerminals(run, view.parts.terms);
  return view.parts;
}

/**
 * Draws a run.
 * @param {HTMLElement} main
 * @param {import('./teamstate.js').TeamRun} run
 */
export function drawRun(main, run) {
  const p = parts(main, run.id);
  const asks = run.inbox.filter(i => i.forYou && !i.answer);
  // A reply being typed survives the redraw, with its caret.
  const typing = /** @type {HTMLInputElement | null} */ (p.asks.querySelector('[data-tm-text]:focus'));
  const caret = typing?.selectionStart ?? null;
  p.head.innerHTML = headHtml(run);
  p.asks.innerHTML = asks.map(item => askHtml(run, item)).join('');
  const again = typing ? /** @type {HTMLInputElement | null} */ (p.asks.querySelector(`[data-tm-text="${typing.dataset.tmText}"]`)) : null;
  if (again) {
    again.focus();
    again.setSelectionRange(caret, caret);
  }
  p.viewbar.innerHTML = `<span class="seg tm-switch"><button data-tm="${RUN_VIEW.map}" class="${view.mode === RUN_VIEW.map ? 'on' : ''}">Map</button><button data-tm="${RUN_VIEW.line}" class="${view.mode === RUN_VIEW.line ? 'on' : ''}">Line</button></span>
    <span class="tm-goal">${escapeHtml(run.goal)}</span>`;
  if (view.mode === RUN_VIEW.map) drawMap(p.view, run, Math.min(view.seen, run.messages.length), asks.length > 0);
  else drawLine(p.view, run);
  view.seen = run.messages.length;
  p.terms.classList.toggle('none-shown', !run.members.some(m => m.shown && memberTab(run.id, m.id)));
  lendTerminals(run.id, p.terms);
}

/** @param {import('./teamstate.js').TeamRun} run */
function headHtml(run) {
  const limit = run.team.costLimit > 0 ? ` of $${run.team.costLimit.toFixed(0)}` : '';
  const live = run.state !== RUN_STATE.done;
  const pause = run.state === RUN_STATE.running ? `<button class="btn" data-tm="${TEAM_ACTION.pause}">Pause</button>`
    : run.state === RUN_STATE.paused ? `<button class="btn" data-tm="${TEAM_ACTION.unpause}">Go on</button>` : '';
  const close = run.state === RUN_STATE.closed ? `<button class="btn primary" data-tm="${TEAM_ACTION.resume}">Resume</button>`
    : live ? `<button class="btn" data-tm="${TEAM_ACTION.closeForNow}">Close for now</button>` : '';
  return `${iconHtml(TEAM_ICON, 'tm-team-ic')}<b class="tm-run-name">${escapeHtml(run.name)}</b>
    <span class="tm-meta"><span class="tm-keep">${escapeHtml(run.team.name)}</span><span title="${escapeHtml(run.folder)}">${iconHtml(ICONS.folder)}<b>${escapeHtml(baseName(run.folder))}</b></span>
    <span title="The team branch: landed tasks go here; nothing is pushed">${iconHtml(ICONS.git)}<b>${escapeHtml(run.teamBranch)}</b></span><span class="tm-keep">${STATE_WORD[run.state] ?? run.state}</span>
    <span class="tm-keep">$${run.cost.toFixed(2)}${limit}</span></span><span class="tm-head-tools">${pause}${close}</span>`;
}

/** @param {string} folder */
const baseName = folder => folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? folder;

/**
 * Something waiting on you, as a card: what it is, and what you can do.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
function askHtml(run, item) {
  const id = escapeHtml(item.id);
  const draft = escapeHtml(drafts.get(item.id) ?? '');
  const reply = (/** @type {string} */ hint) => `<span class="tm-reply"><input class="field" data-tm-text="${id}" placeholder="${hint}" value="${draft}"><button class="btn" data-tm="${TEAM_ACTION.answer}" data-item="${id}">Send</button></span>`;
  const body = (() => {
    switch (item.kind) {
      case TEAM_INBOX.plan:
        return `${run.tasks.map(t => `<div class="tm-plan-task"><span class="tm-tnum">#${t.number}</span><span class="tm-plan-title">${escapeHtml(t.title)}</span>${t.after.length ? `<span class="tm-wait">after ${t.after.map(n => `#${n}`).join(', ')}</span>` : ''}${t.role === 'designer' ? '<span class="tm-wait">design</span>' : ''}</div>`).join('')}
          ${run.planNote ? `<div class="tm-plan-note">${escapeHtml(run.planNote)}</div>` : ''}
          <div class="tm-ask-tools"><span class="tm-reply"><input class="field" data-tm-text="${id}" placeholder="A change, or a question about it" value="${draft}"><button class="btn" data-tm="${TEAM_ACTION.aboutPlan}" data-item="${id}">Send</button></span>
          <button class="btn primary" data-tm="${TEAM_ACTION.approve}">Approve the plan</button></div>`;
      case TEAM_INBOX.question:
        return `<div class="tm-ask-tools">${item.choices.map(c => `<button class="btn${c === item.recommended ? ' primary' : ''}" data-tm="${TEAM_ACTION.answer}" data-item="${id}" data-choice="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}${reply('Your answer')}</div>`;
      case TEAM_INBOX.land:
        return `<div class="tm-ask-tools"><button class="btn primary" data-tm="${TEAM_ACTION.land}" data-task="${item.task}">Land</button></div>`;
      case TEAM_INBOX.goal:
        return `<div class="tm-ask-tools"><button class="btn primary" data-tm="${TEAM_ACTION.closeGoal}">Close the goal</button></div>`;
      case TEAM_INBOX.cost:
      case TEAM_INBOX.stuck:
        return `<div class="tm-ask-tools"><button class="btn primary" data-tm="${TEAM_ACTION.unpause}">Go on</button></div>`;
      case TEAM_INBOX.failed:
        return `<div class="tm-ask-tools"><button class="btn primary" data-tm="${TEAM_ACTION.retry}" data-task="${item.task}">Retry</button></div>`;
      case TEAM_INBOX.noReport:
        return `<div class="tm-ask-tools"><button class="btn" data-tm="${TEAM_ACTION.answer}" data-item="${id}" data-choice="">Remind it</button>${reply('Or tell it something')}</div>`;
      default:
        return `<div class="tm-ask-tools">${reply('Which one, and why')}</div>`;
    }
  })();
  return `<div class="tm-ask"><div class="tm-ask-head">${escapeHtml(nameOf(run, item.from))}${item.task ? ` <span class="tm-tnum">#${item.task}</span>` : ''}<span class="tm-needs">Needs you</span></div>
    <div class="tm-ask-text">${escapeHtml(item.text)}</div>${body}</div>`;
}

/**
 * A run's members, as the rail lists them under it.
 * @param {import('./teamstate.js').TeamRun} run
 */
export const membersHtml = run => run.members.map(m => memberHtml(run, m)).join('');

/**
 * A member in the rail: who, what it's on, and its terminal shown or hidden.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunMember} m
 */
function memberHtml(run, m) {
  const open = !!memberTab(run.id, m.id);
  const task = m.task ? run.tasks.find(t => t.number === m.task) : null;
  const what = !open ? (m.state === MEMBER_STATE.off ? 'Not running' : DOING.starting) : task ? `#${task.number} ${stateWord(task.state)}` : m.state;
  const toggle = open ? `<button class="tm-eye${m.shown ? ' on' : ''}" data-tm="${TEAM_ACTION.show}" data-member="${escapeHtml(m.id)}" title="${m.shown ? 'Hide its terminal' : 'Show its terminal'}">${m.shown ? 'Hide' : 'Show'}</button>` : '';
  return `<div class="tm-mem st-${open ? m.state : MEMBER_STATE.off}">${agentBadge(m.agent)}<span class="tm-mem-name">${escapeHtml(m.name)}</span><span class="tm-mem-what">${escapeHtml(what)}</span>${toggle}</div>`;
}

/**
 * A click in the run view: the view switch, or something you do in the run.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {HTMLElement} target
 * @param {() => void} redraw
 */
export function clickRun(run, target, redraw) {
  const button = /** @type {HTMLElement | null} */ (target.closest('[data-tm]'));
  const what = button?.dataset.tm;
  if (!button || !what) return;
  if (what === RUN_VIEW.map || what === RUN_VIEW.line) {
    view.mode = what;
    redraw();
    return;
  }
  if (what === TEAM_ACTION.show) {
    const member = run.members.find(m => m.id === button.dataset.member);
    if (member) showMember(run.id, member.id, !member.shown);
    return;
  }
  const item = button.dataset.item;
  const field = /** @type {HTMLInputElement | null} */ (item ? button.closest('.tm-ask')?.querySelector(`[data-tm-text="${item}"]`) ?? null : null);
  const text = button.dataset.choice ?? field?.value.trim() ?? '';
  if ((what === TEAM_ACTION.aboutPlan || (what === TEAM_ACTION.answer && button.dataset.choice === undefined)) && !text) return field?.focus();
  const task = button.dataset.task ? Number(button.dataset.task) : undefined;
  teamAction(run.id, what, { item, text, task }).then(() => { if (item) drafts.delete(item); }).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
}
