// @ts-check
// A run on its page (js/teampage.js): the page's bar (state, cost, Map, Line or Summary, Pause, Close for now), the
// Map, the Line or the Summary (js/teamsummary.js), and under it the tasks, terminals and Activity
// (js/teamrunparts.js). What waits on you is
// answered in the notification center's Teams tab (js/teaminbox.js); only the plan shows here too, and in a window of
// its own, which has no notification center, everything does. A task to accept has its card on both (js/teamaccept.js).

import { emit, EVENTS } from './store.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_INBOX, TEAM_ACTION, MEMBER_STATE } from './constants.js';
import { teamAction, asksOf, goalAsk, planAsk, workspaceOfRun } from './teamstate.js';
import { summaryHtml, defaultChoice, SUMMARY_ACT, FIN_FIELD, ACTIVITY_USUAL } from './teamsummary.js';
import { ACT_CLICK, ACT_FILTER } from './teamactivity.js';
import { addTasks, workspaceList, findTask } from './todo.js';
import { planViewHtml, planReadHtml } from './teamplan.js';
import { goalRowHtml } from './teamgoalrow.js';
import { clickPlan } from './teamplanact.js';
import { drawMap, drawLine, stateWord, DOING } from './teamviews.js';
import { showMember, memberTab } from './teamterminals.js';
import { makeParts, drawUnder, clickUnder, atEnd } from './teamrunparts.js';
import { clickResolve } from './teamresolveact.js';
import { RUN_VIEW, viewOf, viewBeforeStart } from './teamrunview.js';
import { drawPlanning, leavePlanning, clickPlanning } from './teamplanning.js';
import { acceptedLinesHtml, youText } from './teamaccept.js';
import { clickAccept } from './teamacceptact.js';
import { setRunAllowEverything } from './teamallow.js';
import { toggleFold, FOLD_ACT } from './teamshort.js';
import { LINK_HREF } from './markdown.js';
import { patchHtml } from './patchdom.js';

import { runBarHtml, PAGE_ACT } from './teamrunbar.js';
import { askHtml, draftOf, dropDraft, keepDraft } from './teamasks.js';
import { waitsText } from './teamlimits.js';

export { RUN_VIEW, ownView } from './teamrunview.js';
export { keepDraft } from './teamasks.js';
export { PAGE_ACT };
/** The run page's look while it shows the Summary: the summary takes the room of the members and Activity. */
const SUMMARY_MODE = 'tm-summary-mode';
/** What waits on you that the page shows too: a task's changes, and the output of a check that already fails. @type {readonly string[]} */
const ON_THE_PAGE = Object.freeze([TEAM_INBOX.land, TEAM_INBOX.check]);
/** The part of the plan that scrolls. */
const PLAN_SCROLLS = '.tm-plan-main';
/** The views the plan can be read from, as its way back names them. */
const BACK_LABEL = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({ [RUN_VIEW.map]: 'Map', [RUN_VIEW.line]: 'Line' }));
/** The parts of the Summary that scroll, beside Activity at its end: the summary, and its side column. */
const SUMMARY_SCROLLS = Object.freeze(['.tm-sum-main', '.tm-sum-side']);
const SUMMARY_ACTIVITY = '.tm-sum-act .tm-acts';

/** What's picked in each run's summary before Finish the run. @type {Map<string, import('./teamstate.js').FinishChoice>} */
const choices = new Map();
/** Runs whose summary was put in front once, when it came (or when their page first opened with it). */
const summaryShown = new Set();

/** @param {import('./teamstate.js').TeamRun} run */
const choiceOf = run => choices.get(run.id) ?? defaultChoice(run);

/**
 * A choice in the summary changed: where the changes go, or one of the switches.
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

/** @typedef {{ folded: boolean, filter: string }} SummaryActivity */
/** Activity under each run's Summary (open until you fold it there), and its filter. @type {Map<string, SummaryActivity>} */
const summaryActivities = new Map();
/** @param {string} run @returns {SummaryActivity} */
const summaryActivityOf = run => summaryActivities.get(run) ?? ACTIVITY_USUAL;

/**
 * The run view's parts in `main`, made once per run shown (js/teamrunparts.js).
 * @param {HTMLElement} main
 * @param {string} run
 */
function parts(main, run) {
  const view = viewOf(run);
  if (view.run === run && main.contains(view.parts.terms)) return view.parts;
  view.parts = makeParts(main);
  view.run = run;
  view.seen = Number.MAX_SAFE_INTEGER; // the messages already there don't travel again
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
  // The page shows one run after another: a plan opened to read stays with its run.
  else if (view.mode === RUN_VIEW.readPlan && view.reading?.run !== run.id) view.mode = view.reading?.back ?? RUN_VIEW.map;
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
  const asks = [...asksOf(run).filter(i => all || i === plan || ON_THE_PAGE.includes(i.kind)), ...(goal ? [goal] : [])].filter(i => !(planned && i === plan));
  const summary = view.mode === RUN_VIEW.summary && !!run.summary;
  const reading = view.mode === RUN_VIEW.readPlan;
  const covered = summary || planned || reading;
  drawTyped(p.asks, asks.map(item => askHtml(run, item)).join('') + (covered ? '' : acceptedLinesHtml(run)));
  main.classList.toggle(SUMMARY_MODE, covered);
  patchHtml(p.goal, view.mode === RUN_VIEW.planning ? '' : goalRowHtml(run, { covered }));
  if (view.mode !== RUN_VIEW.planning) leavePlanning(main, run);
  if (view.mode === RUN_VIEW.planning) drawPlanning(main, p.view, run);
  else if (planned && plan) drawPlan(p.view, planViewHtml(run, plan, draftOf, fromTodo(run, all)));
  else if (reading) drawReadPlan(p.view, run);
  else if (summary) drawSummary(p.view, run);
  else if (view.mode === RUN_VIEW.line) drawLine(p.view, run);
  else drawMap(p.view, run, { seen: Math.min(view.seen, run.messages.length), youAsked: asksOf(run).length ? youText(run) : '', hasTerminal: id => !!memberTab(run.id, id) });
  view.seen = run.messages.length;
  drawUnder(p, run, { onMap: !covered && view.mode === RUN_VIEW.map, sizing: !covered && view.mode !== RUN_VIEW.planning });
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
 * @param {string} html
 */
function drawPlan(el, html) {
  const scrolled = el.querySelector(PLAN_SCROLLS)?.scrollTop ?? 0;
  drawTyped(el, html);
  const again = el.querySelector(PLAN_SCROLLS);
  if (again) again.scrollTop = scrolled;
}

/**
 * Where the plan came from, when its To do task is still there. away: no To do panel to open it in.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {boolean} away
 */
const fromTodo = (run, away) => (run.todo && findTask(run.todo.task) ? { link: !away } : null);

/**
 * The approved plan, to read.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 */
function drawReadPlan(el, run) {
  const back = viewOf(run.id).reading?.back ?? RUN_VIEW.map;
  drawPlan(el, planReadHtml(run, { view: back, label: BACK_LABEL[back] }, !!fromTodo(run, true)));
}

/**
 * The Summary, drawn again as the run changes (Finish the run's steps), where it was scrolled to.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 */
function drawSummary(el, run) {
  const activity = summaryActivityOf(run.id);
  const scrolled = SUMMARY_SCROLLS.map(s => el.querySelector(s)?.scrollTop ?? 0);
  const acts = /** @type {HTMLElement | null} */ (el.querySelector(SUMMARY_ACTIVITY));
  // Activity keeps its place, or goes to its end (the newest in view): when it was there, just opened, or filtered anew.
  const sameList = acts?.dataset.filter === activity.filter;
  const actsAt = acts && sameList && !atEnd(acts) ? acts.scrollTop : null;
  const focused = /** @type {HTMLInputElement | null} */ (el.querySelector(':is([data-tm], [data-tm-fin]):focus'));
  el.innerHTML = summaryHtml(run, choiceOf(run), activity);
  SUMMARY_SCROLLS.forEach((s, i) => {
    const again = el.querySelector(s);
    if (again) again.scrollTop = scrolled[i];
  });
  const actsAgain = /** @type {HTMLElement | null} */ (el.querySelector(SUMMARY_ACTIVITY));
  if (actsAgain) {
    actsAgain.dataset.filter = activity.filter;
    actsAgain.scrollTop = actsAt ?? actsAgain.scrollHeight;
  }
  // What you were on (Enter on Activity, a filter, a switch) keeps the keyboard.
  if (focused) /** @type {HTMLElement | null} */ (el.querySelector(sameInSummary(focused)))?.focus({ preventScroll: true });
}

/** Finds a button, a switch or a place for the changes again in the summary drawn anew. @param {HTMLInputElement} el */
function sameInSummary({ dataset, type, value }) {
  if (dataset.tmFin) return `[data-tm-fin="${dataset.tmFin}"]${type === 'radio' ? `[value="${value}"]` : ''}`;
  const action = `[data-tm="${dataset.tm}"]`;
  if (dataset.path !== undefined) return `${action}[data-path="${CSS.escape(dataset.path)}"]`;
  if (dataset.text !== undefined) return `${action}[data-text="${CSS.escape(dataset.text)}"]`;
  return dataset.filter ? `${action}[data-filter="${dataset.filter}"]` : action;
}

/**
 * The page's bar for a run (js/teamrunbar.js).
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ away: boolean }} where away: the page is in a window of its own
 */
export const runTopHtml = (run, { away }) => runBarHtml(run, { away });

/**
 * What a member is at, in a few words: its task and that task's state, or its own state.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunMember} m
 */
export function memberDoing(run, m) {
  const waits = waitsText(run, m);
  if (waits) return waits;
  if (!memberTab(run.id, m.id)) return m.state === MEMBER_STATE.off ? 'Not running' : DOING.starting;
  const task = m.task ? run.tasks.find(t => t.number === m.task) : null;
  return task ? `#${task.number} ${stateWord(task.state)}` : m.state;
}

/**
 * A click on a run's page: the view switch, Tasks or Activity folded, a member's card, or something you do in the run. What the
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
  if (clickUnder(run, button, what, redraw)) return null;
  if (clickPlan(run, button, what, { draftOf, keepDraft, redraw })) return null;
  if (clickPlanning(run, what, redraw)) return null;
  if (clickAccept(run, button, what, { draftOf, dropDraft, redraw })) return null;
  if (what === TEAM_ACTION.allowEverything || what === TEAM_ACTION.noAllowEverything) {
    setRunAllowEverything(run, what === TEAM_ACTION.allowEverything).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
    return null;
  }
  if (what === FOLD_ACT) return toggleFold(run.id, button.dataset.fold ?? ''), redraw(), null;
  if (what === ACT_CLICK.fold || what === ACT_CLICK.filter) {
    const activity = summaryActivityOf(run.id);
    summaryActivities.set(run.id, what === ACT_CLICK.fold ? { ...activity, folded: !activity.folded } : { ...activity, filter: button.dataset.filter ?? ACT_FILTER.all });
    redraw();
    return null;
  }
  if (what === RUN_VIEW.readPlan) {
    const view = viewOf(run.id);
    view.reading = { run: run.id, back: view.mode };
    view.mode = what;
    redraw();
    return null;
  }
  if (what === RUN_VIEW.plan || what === RUN_VIEW.map || what === RUN_VIEW.line || what === RUN_VIEW.summary) {
    viewOf(run.id).mode = what;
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
  teamAction(run.id, what, { item, text, task }).then(() => { if (item) dropDraft(item); }).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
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
