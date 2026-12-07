// @ts-check
// A run on its page (js/teampage.js): the page's bar (state, cost, Map, Line or Summary, Pause, Close for now), the
// Map, the Line or the Summary (js/teamsummary.js), the members with their terminals shown or hidden, and Activity,
// what was said and when. What waits on you is
// answered in the notification center's Teams tab (js/teaminbox.js); only the plan shows here too, and in a window of
// its own, which has no notification center, everything does. A task to accept has its card on both (js/teamaccept.js).

import { escapeHtml, ICONS } from './ui.js';
import { emit, EVENTS } from './store.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_INBOX, TEAM_ACTION, MEMBER_STATE } from './constants.js';
import { teamAction, asksOf, goalAsk, planAsk, workspaceOfRun } from './teamstate.js';
import { summaryHtml, defaultChoice, goalDetailsHtml, SUMMARY_ACT, FIN_FIELD } from './teamsummary.js';
import { activityLinesHtml, ACT_CLICK, ACT_FILTER } from './teamactivity.js';
import { addTasks, workspaceList, findTask } from './todo.js';
import { planViewHtml, hasOrchestrator, changeFieldHtml } from './teamplan.js';
import { clickPlan } from './teamplanact.js';
import { afterText } from './teamwho.js';
import { drawMap, drawLine, agentBadge, nameOf, stateWord, iconHtml, DOING } from './teamviews.js';
import { showMember, memberTab, lendTerminals } from './teamterminals.js';
import { clickResolve } from './teamresolveact.js';
import { RUN_VIEW, viewOf, viewBeforeStart } from './teamrunview.js';
import { drawPlanning, leavePlanning, clickPlanning } from './teamplanning.js';
import { acceptCardHtml, acceptedLinesHtml, youText } from './teamaccept.js';
import { clickAccept, isWritingBack } from './teamacceptact.js';
import { toggleFold, FOLD_ACT } from './teamshort.js';
import { LINK_HREF } from './markdown.js';
import { patchHtml } from './patchdom.js';

import { runBarHtml, PAGE_ACT } from './teamrunbar.js';

export { RUN_VIEW, ownView } from './teamrunview.js';
export { PAGE_ACT };
/** The run page's look while it shows the Summary: the summary takes the room of the members and Activity. */
const SUMMARY_MODE = 'tm-summary-mode';
/** The part of the plan that scrolls. */
const PLAN_SCROLLS = '.tm-plan-main';
/** The parts of the Summary that scroll: the summary, and Activity under it once opened. */
const SUMMARY_SCROLLS = '.tm-sum-main';
const SUMMARY_ACTIVITY = '.tm-sum-act .tm-acts';
/** A terminal shown or hidden, drawn on the pixel grid at 16 px. */
const EYE_ICON = '<svg viewBox="0 0 16 16"><path d="M1.5 8.5c1.7-2.7 4-4 7-4s5.3 1.3 7 4c-1.7 2.7-4 4-7 4s-5.3-1.3-7-4z"/><circle cx="8.5" cy="8.5" r="2"/></svg>';
/** Activity counts as scrolled to its end within this many pixels of it: a new line then stays in view. */
const AT_END_PX = 4;
/** Activity folded to its heading. */
const FOLDED = 'folded';

/** Replies being typed, by the item they answer: a redraw puts them back. @type {Map<string, string>} */
const drafts = new Map();
/** What's picked in each run's summary before Finish the run. @type {Map<string, import('./teamstate.js').FinishChoice>} */
const choices = new Map();
/** Runs whose summary was put in front once, when it came (or when their page first opened with it). */
const summaryShown = new Set();

/** @param {import('./teamstate.js').TeamRun} run */
const choiceOf = run => choices.get(run.id) ?? defaultChoice(run);

/**
 * A choice in the summary changed: where the changes go, or one of the ticks.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {HTMLElement} target
 * @param {() => void} redraw
 */
export function pickFinish(run, target, redraw) {
  const field = target.dataset.tmFin;
  if (!field) return;
  const input = /** @type {HTMLInputElement} */ (target);
  const value = field === FIN_FIELD.changes ? input.value : input.checked;
  choices.set(run.id, { ...choiceOf(run), [field]: value });
  redraw();
}

/**
 * Keeps a reply as it's typed.
 * @param {HTMLElement} target
 */
export function keepDraft(target) {
  const item = target.dataset.tmText;
  if (item) drafts.set(item, /** @type {HTMLInputElement} */ (target).value);
}

/** @typedef {{ folded: boolean, filter: string }} SummaryActivity */
/** Activity under each run's Summary (folded until you open it there), and its filter. @type {Map<string, SummaryActivity>} */
const summaryActivities = new Map();
/** @param {string} run @returns {SummaryActivity} */
const summaryActivityOf = run => summaryActivities.get(run) ?? { folded: true, filter: ACT_FILTER.all };

/**
 * Builds the run view's parts in `main`, once per run shown; the terminals' place is made once and kept.
 * @param {HTMLElement} main
 * @param {string} run
 */
function parts(main, run) {
  const view = viewOf(run);
  if (view.run === run && main.contains(view.parts.terms)) return view.parts;
  main.innerHTML = `<div class="tm-asks"></div><div class="tm-viewcard"><div class="tm-view"></div></div>
    <div class="tm-lower"><div class="tm-members"><div class="tm-strip"></div>
      <div class="tm-terms"><div class="tm-terms-empty">No terminals shown. Show a member's with its eye: they run either way.</div></div></div>
      <aside class="tm-activity"><button class="tm-act-head" data-tm="${PAGE_ACT.fold}">${iconHtml(ICONS.chevronDown)}Activity</button><div class="tm-acts"></div></aside></div>`;
  const pick = (/** @type {string} */ c) => /** @type {HTMLElement} */ (main.querySelector(`.${c}`));
  view.parts = { asks: pick('tm-asks'), view: pick('tm-view'), strip: pick('tm-strip'), terms: pick('tm-terms'), activity: pick('tm-activity'), acts: pick('tm-acts') };
  view.run = run;
  view.seen = Number.MAX_SAFE_INTEGER; // the messages already there don't travel again
  lendTerminals(run, view.parts.terms);
  return view.parts;
}

/**
 * Before the run starts, its one view (Planning while it plans, the plan while that waits on you); a plan approved goes
 * back to the Map; the summary when it came, in front once. The bar and the page both ask, whichever draws first.
 * Returns the plan waiting on you, if one does.
 * @param {import('./teamstate.js').TeamRun} run
 */
function frontView(run) {
  const view = viewOf(run.id);
  const plan = planAsk(run);
  const before = viewBeforeStart(run, !!plan);
  if (before) view.mode = before;
  else if (view.mode === RUN_VIEW.plan || view.mode === RUN_VIEW.planning) view.mode = RUN_VIEW.map;
  if (run.summary && !summaryShown.has(run.id)) {
    summaryShown.add(run.id);
    view.mode = RUN_VIEW.summary;
  }
  return plan;
}

/**
 * Draws a run.
 * @param {HTMLElement} main
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ all: boolean }} shows all: everything that waits on you is answered here (a window of its own); else only the plan
 */
export function drawRun(main, run, { all }) {
  const view = viewOf(run.id);
  const p = parts(main, run.id);
  const plan = frontView(run);
  const planned = view.mode === RUN_VIEW.plan && !!plan;
  // The plan in front is answered there; on Map or Line its card shows above, as before.
  // In its own window the goal that looks done shows too, as done: it waits only for Finish the run.
  const goal = all ? goalAsk(run) : null;
  const asks = [...asksOf(run).filter(i => all || i === plan || i.kind === TEAM_INBOX.land), ...(goal ? [goal] : [])].filter(i => !(planned && i === plan));
  const summary = view.mode === RUN_VIEW.summary && !!run.summary;
  drawTyped(p.asks, asks.map(item => askHtml(run, item)).join('') + (summary || planned ? '' : acceptedLinesHtml(run)));
  main.classList.toggle(SUMMARY_MODE, summary || planned);
  if (view.mode !== RUN_VIEW.planning) leavePlanning(main, run);
  if (view.mode === RUN_VIEW.planning) drawPlanning(main, p.view, run);
  else if (planned && plan) drawPlan(p.view, run, plan, all);
  else if (summary) drawSummary(p.view, run);
  else if (view.mode === RUN_VIEW.line) drawLine(p.view, run);
  else drawMap(p.view, run, Math.min(view.seen, run.messages.length), asksOf(run).length ? youText(run) : '');
  view.seen = run.messages.length;
  patchHtml(p.strip, run.members.map(m => memberHtml(run, m)).join(''));
  p.terms.classList.toggle('none-shown', !run.members.some(m => m.shown && memberTab(run.id, m.id)));
  drawActivity(p, run);
  lendTerminals(run.id, p.terms);
}

/**
 * Draws markup with fields in it again: what's typed stays, with its caret, and so does where its boxes are scrolled to.
 * @param {HTMLElement} el
 * @param {string} html
 */
function drawTyped(el, html) {
  const typing = /** @type {HTMLInputElement | null} */ (el.querySelector('[data-tm-text]:focus'));
  const [start, end] = [typing?.selectionStart ?? null, typing?.selectionEnd ?? null];
  patchHtml(el, html);
  const field = typing ? /** @type {HTMLInputElement | null} */ (el.querySelector(`[data-tm-text="${typing.dataset.tmText}"]`)) : null;
  if (!field) return;
  field.focus();
  field.setSelectionRange(start, end);
}

/**
 * The plan written out, drawn again where it was scrolled to, with what's typed and where.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 * @param {boolean} away in a window of its own, where there's no To do to open
 */
function drawPlan(el, run, item, away) {
  const scrolled = el.querySelector(PLAN_SCROLLS)?.scrollTop ?? 0;
  drawTyped(el, planViewHtml(run, item, draftOf, run.todo && findTask(run.todo.task) ? { link: !away } : null));
  const again = el.querySelector(PLAN_SCROLLS);
  if (again) again.scrollTop = scrolled;
}

/** What's typed in a field on the page, by its key. @param {string} key */
const draftOf = key => drafts.get(key) ?? '';

/**
 * The Summary, drawn again as the run changes (Finish the run's steps), where it was scrolled to.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 */
function drawSummary(el, run) {
  const activity = summaryActivityOf(run.id);
  const scrolled = el.querySelector(SUMMARY_SCROLLS)?.scrollTop ?? 0;
  const acts = /** @type {HTMLElement | null} */ (el.querySelector(SUMMARY_ACTIVITY));
  // Activity keeps its place, or goes to its end (the newest in view): when it was there, just opened, or filtered anew.
  const sameList = acts?.dataset.filter === activity.filter;
  const actsAt = acts && sameList && acts.scrollHeight - acts.scrollTop - acts.clientHeight >= AT_END_PX ? acts.scrollTop : null;
  const focused = /** @type {HTMLElement | null} */ (el.querySelector('[data-tm]:focus'));
  el.innerHTML = summaryHtml(run, choiceOf(run), activity);
  const again = el.querySelector(SUMMARY_SCROLLS);
  if (again) again.scrollTop = scrolled;
  const actsAgain = /** @type {HTMLElement | null} */ (el.querySelector(SUMMARY_ACTIVITY));
  if (actsAgain) {
    actsAgain.dataset.filter = activity.filter;
    actsAgain.scrollTop = actsAt ?? actsAgain.scrollHeight;
  }
  // The button you were on (Enter on Activity, a filter) keeps the keyboard.
  const filter = focused?.dataset.filter ? `[data-filter="${focused.dataset.filter}"]` : '';
  if (focused) /** @type {HTMLElement | null} */ (el.querySelector(`[data-tm="${focused.dataset.tm}"]${filter}`))?.focus();
}

/**
 * Activity: what members, you and Termilly said to each other, each line with its time, the newest last and in view.
 * @param {Record<string, HTMLElement>} p
 * @param {import('./teamstate.js').TeamRun} run
 */
function drawActivity(p, run) {
  p.activity.classList.toggle(FOLDED, viewOf(run.id).folded);
  const atEnd = p.acts.scrollHeight - p.acts.scrollTop - p.acts.clientHeight < AT_END_PX;
  patchHtml(p.acts, activityLinesHtml(run, run.messages));
  if (atEnd) p.acts.scrollTop = p.acts.scrollHeight;
}

/**
 * The page's bar for a run (js/teamrunbar.js).
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ away: boolean }} where away: the page is in a window of its own
 */
export const runTopHtml = (run, { away }) => runBarHtml(run, { away, plan: !!frontView(run) });


/**
 * Something waiting on you, as a card: what it is, and what you can do.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
function askHtml(run, item) {
  if (item.kind === TEAM_INBOX.land) return acceptCardHtml(run, item, isWritingBack(item.id) ? draftOf(item.id) : null);
  const id = escapeHtml(item.id);
  const draft = escapeHtml(drafts.get(item.id) ?? '');
  const reply = (/** @type {string} */ hint) => `<span class="tm-reply"><input class="field" data-tm-text="${id}" placeholder="${hint}" value="${draft}"><button class="btn" data-tm="${TEAM_ACTION.answer}" data-item="${id}">Send</button></span>`;
  const body = (() => {
    switch (item.kind) {
      case TEAM_INBOX.plan:
        return `${run.tasks.map(t => `<div class="tm-plan-task"><span class="tm-tnum">#${t.number}</span><span class="tm-plan-title">${escapeHtml(t.title)}</span>${t.after.length ? `<span class="tm-wait">${afterText(t)}</span>` : ''}${t.role === 'designer' ? '<span class="tm-wait">design</span>' : ''}</div>`).join('')}
          ${run.planNote ? `<div class="tm-plan-note">${escapeHtml(run.planNote)}</div>` : ''}
          <div class="tm-ask-tools">${hasOrchestrator(run) ? changeFieldHtml(id, draft, 'A change, or a question about it') : ''}
          <button class="btn primary" data-tm="${TEAM_ACTION.approve}">Approve the plan</button></div>`;
      case TEAM_INBOX.question:
        return `<div class="tm-ask-tools">${item.choices.length ? `<div class="team-choices">${item.choices.map(c => `<button class="btn${c === item.recommended ? ' primary' : ''}" data-tm="${TEAM_ACTION.answer}" data-item="${id}" data-choice="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>` : ''}${reply('Your answer')}</div>`;
      case TEAM_INBOX.goal:
        return `${goalDetailsHtml(run)}<div class="tm-ask-tools"><button class="btn primary" data-tm="${RUN_VIEW.summary}">Show the summary</button></div>`;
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
  return `<div class="tm-ask"><div class="tm-ask-head">${escapeHtml(nameOf(run, item.from))}${item.task ? ` <span class="tm-tnum">#${item.task}</span>` : ''}${item.kind === TEAM_INBOX.goal ? '<span class="tm-needs done">Done</span>' : '<span class="tm-needs">Needs you</span>'}</div>
    ${item.kind === TEAM_INBOX.goal && run.summary ? '' : `<div class="tm-ask-text">${escapeHtml(item.text)}</div>`}${body}</div>`;
}

/**
 * What a member is at, in a few words: its task and that task's state, or its own state.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunMember} m
 */
export function memberDoing(run, m) {
  if (!memberTab(run.id, m.id)) return m.state === MEMBER_STATE.off ? 'Not running' : DOING.starting;
  const task = m.task ? run.tasks.find(t => t.number === m.task) : null;
  return task ? `#${task.number} ${stateWord(task.state)}` : m.state;
}

/**
 * A member over the terminals: who, what it's at, and its eye, which shows its terminal on the page or takes it off.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunMember} m
 */
function memberHtml(run, m) {
  const open = !!memberTab(run.id, m.id);
  const inside = `${agentBadge(m.agent)}<span class="tm-mem-name">${escapeHtml(m.name)}</span><span class="tm-mem-what">${escapeHtml(memberDoing(run, m))}</span>`;
  if (!open) return `<span class="tm-mem st-${MEMBER_STATE.off}">${inside}</span>`;
  return `<button class="tm-mem st-${m.state}${m.shown ? ' on' : ''}" data-tm="${TEAM_ACTION.show}" data-member="${escapeHtml(m.id)}" aria-pressed="${m.shown}" title="${m.shown ? 'Hide its terminal' : 'Show its terminal'}">${inside}${iconHtml(EYE_ICON, 'tm-eye')}</button>`;
}

/**
 * A click on a run's page: the view switch, Activity folded, a member's eye, or something you do in the run. What the
 * page itself must do (PAGE_ACT.ownWindow) is given back.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {HTMLElement} target
 * @param {() => void} redraw
 * @returns {string | null}
 */
export function clickRun(run, target, redraw) {
  const link = target.closest(`[${LINK_HREF}]`);
  if (link) return send(PAGE.openUrl, { url: link.getAttribute(LINK_HREF) }), null;
  const button = /** @type {HTMLElement | null} */ (target.closest('[data-tm]'));
  const what = button?.dataset.tm;
  if (!button || !what) return null;
  if (what === PAGE_ACT.ownWindow) return what;
  if (what === PAGE_ACT.needs) return emit(EVENTS.openInbox, { teams: true }), null;
  if (clickSummary(run, button, what)) return null;
  if (clickPlan(run, button, what, { draftOf, redraw })) return null;
  if (clickPlanning(run, what, redraw)) return null;
  if (clickAccept(run, button, what, { draftOf, dropDraft: key => void drafts.delete(key), redraw })) return null;
  if (what === FOLD_ACT) return toggleFold(run.id, button.dataset.fold ?? ''), redraw(), null;
  if (what === ACT_CLICK.fold || what === ACT_CLICK.filter) {
    const activity = summaryActivityOf(run.id);
    summaryActivities.set(run.id, what === ACT_CLICK.fold ? { ...activity, folded: !activity.folded } : { ...activity, filter: button.dataset.filter ?? ACT_FILTER.all });
    redraw();
    return null;
  }
  if (what === RUN_VIEW.plan || what === RUN_VIEW.map || what === RUN_VIEW.line || what === RUN_VIEW.summary || what === PAGE_ACT.fold) {
    const view = viewOf(run.id);
    if (what === PAGE_ACT.fold) view.folded = !view.folded;
    else view.mode = what;
    redraw();
    return null;
  }
  if (what === TEAM_ACTION.show) {
    const member = run.members.find(m => m.id === button.dataset.member);
    if (member) showMember(run.id, member.id, !member.shown);
    return null;
  }
  const item = button.dataset.item;
  const field = /** @type {HTMLInputElement | null} */ (item ? button.closest('.tm-ask, .tm-plan')?.querySelector(`[data-tm-text="${item}"]`) ?? null : null);
  const text = button.dataset.choice ?? field?.value.trim() ?? '';
  if ((what === TEAM_ACTION.aboutPlan || (what === TEAM_ACTION.answer && button.dataset.choice === undefined)) && !text) return field?.focus(), null;
  const task = button.dataset.task ? Number(button.dataset.task) : undefined;
  teamAction(run.id, what, { item, text, task }).then(() => { if (item) drafts.delete(item); }).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
  return null;
}

/**
 * A click in the summary the page does itself: Finish the run with what's picked, something noticed added to To do,
 * the pull request opened. True when it was one.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {HTMLElement} button
 * @param {string} what
 */
function clickSummary(run, button, what) {
  const failed = (/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed });
  if (clickResolve(run, what)) return true;
  if (what === TEAM_ACTION.finish) {
    teamAction(run.id, what, { finish: choiceOf(run) }).catch(failed);
    return true;
  }
  if (what === SUMMARY_ACT.openFile) {
    send(PAGE.openPath, { path: button.dataset.path });
    return true;
  }
  if (what === SUMMARY_ACT.openPr) {
    send(PAGE.openUrl, { url: button.dataset.url });
    return true;
  }
  if (what !== SUMMARY_ACT.addTodo) return false;
  const ws = workspaceOfRun(run);
  if (!ws) return true;
  addTasks(workspaceList(ws), [{ text: button.dataset.text ?? '', details: `Noticed by the team run ${run.name}` }]);
  showToast({ text: `Added to ${ws.name}'s To do`, state: TOAST.done });
  return true;
}

/**
 * Puts a run's Summary in front, for when its page opens next (the notification center's Show the summary).
 * @param {string} run
 */
export function showSummary(run) {
  summaryShown.add(run);
  viewOf(run).mode = RUN_VIEW.summary;
}
