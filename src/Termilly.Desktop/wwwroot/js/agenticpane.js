// @ts-check
// A workspace's item in the sidebar in Agentic (research/mockups/agentic-view, E): its chat, under it the agents that chat
// started in groups, what needs the user first, then the time line of the chat and all
// of them (js/agentictimeline.js). A click on an agent shows what it did, there and in the time line; Look inside goes to it.
// A workspace with more chats lists them all, and shows this for the one in front. The rows are the list's own (js/sidebar.js), the looks css/agentic.css.

import { state, emit, tabsOf, workOf, counted, ACTIVITY, EVENTS } from './store.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { focusTab } from './panes.js';
import { AGENT_STATE } from './constants.js';
import { PAGE } from './protocol.js';
import { send } from './host.js';
import { LINK_HREF } from './markdown.js';
import { countCircleHtml, COUNT_KIND } from './countcircles.js';
import { startedFamilies, familyInFront } from './focusviewrules.js';
import { listActivityOf } from './listactivity.js';
import { isLive, WORKER_STATE } from './workerrules.js';
import { terminalsOf } from './closedorigin.js';
import { menuOf, pick, isCompact, chatPrompts, promptsIn, scrollToPrompt } from './compact.js';
import { menuKey } from './compactcard.js';
import { choicesHtml, openSent } from './sentlines.js';
import { stepsOf } from './workspacenews.js';
import { STANDS, standsIn } from './agenticrules.js';
import { ATTR, EVENT, isOpen, setFold, chevron, foldAttributes, capHtml } from './agenticparts.js';
import { saidHtml } from './agenticsaid.js';
import { timeLineHtml, agentNewsHtml, setTimeLineBy } from './agentictimeline.js';

/** @typedef {import('./agenticrules.js').News} News */
/** @typedef {import('./agenticparts.js').RowHtml} RowHtml */
/** @typedef {import('./agenticparts.js').Shown} Shown */

/** The fold of every question, and how many show before "more". */
const ASKS_ALL = 'asks:all';
const ASKS_SHOWN = 3;
/** Done starts folded with this many. */
const DONE_FOLDED = 4;

const GROUPS = Object.freeze([
  { id: STANDS.needs, name: 'Needs you' }, { id: STANDS.working, name: 'Working' }, { id: STANDS.idle, name: 'Idle' }, { id: STANDS.done, name: 'Done' },
]);
/** What a terminal that still runs is doing. @type {readonly string[]} */
const RUNS = Object.freeze([ACTIVITY.spin, ACTIVITY.percent]);

/** Whose news alone show, by workspace. @type {Map<string, string>} */
const onlyIn = new Map();

const kidKey = (/** @type {string} */ id) => `kid:${id}`;

// ---- Which group ----

/** @param {Tab} tab */
function standOf(tab) {
  const worker = tab.worker?.state ?? '';
  return standsIn({
    needs: listActivityOf(tab)?.kind === ACTIVITY.needs || worker === WORKER_STATE.needsYou,
    failed: tab.agent?.state === AGENT_STATE.error,
    busy: RUNS.includes(workOf(tab)?.kind ?? '') || isLive(worker),
    // Looked at, an agent that finished is idle again.
    finished: !!tab.agent?.hadTurn || worker === WORKER_STATE.done || !!tab.worktree?.merged,
  });
}

// ---- The agents ----

/** What one that needs the user asks, with the buttons that answer it there. @param {Tab} tab */
function askHtml(tab) {
  const menu = menuOf(tab);
  const says = menu?.title ?? (tab.agent?.state === AGENT_STATE.error ? tab.agent.message : listActivityOf(tab)?.title) ?? '';
  const choices = menu ? choicesHtml(menu, ATTR.pick) : '';
  return `<div class="ag-ask" data-of="${escapeHtml(tab.id)}" data-asked="${menu ? escapeHtml(menuKey(menu)) : ''}">${says ? `<span>${escapeHtml(says)}</span>` : ''}<span class="ag-acts">${choices || insideHtml(tab)}</span></div>`;
}

const insideHtml = (/** @type {Tab} */ tab) => `<button class="btn small" ${ATTR.go}="${escapeHtml(tab.id)}">Look inside</button>`;

/** What an open agent said last, then what it did, newest first. @param {Shown} shown @param {Tab} tab @param {News[]} its */
function laneHtml(shown, tab, its) {
  const changes = tab.worktree ? `<button class="btn small" ${ATTR.changes}="${escapeHtml(tab.id)}">Changes</button>` : '';
  return saidHtml(shown, tab) + agentNewsHtml(shown, its)
    + `<div class="ag-more"><span class="ag-acts">${insideHtml(tab)}${changes}</span></div>`;
}

/** @param {Shown} shown @param {Tab} tab @param {string} group */
function kidHtml(shown, tab, group) {
  const open = isOpen(shown, kidKey(tab.id)), its = shown.news.filter(one => one.tab === tab.id);
  const end = `${its.length ? `<small class="ag-n" title="${counted(its.length, EVENT)}">${its.length}</small>` : ''}${chevron(open)}`;
  return `<div class="worker-tree ag-kid${open ? ' open' : ''}" ${ATTR.kid}="${escapeHtml(tab.id)}">${shown.rowHtml(tab, true, [], end)}`
    + `${group === STANDS.needs ? askHtml(tab) : ''}${open ? laneHtml(shown, tab, its) : ''}</div>`;
}

/** @param {Shown} shown @param {Tab[]} kids */
function groupsHtml(shown, kids) {
  const stands = new Map(kids.map(tab => [tab, standOf(tab)]));
  return GROUPS.map(({ id, name }) => {
    const here = kids.filter(tab => stands.get(tab) === id), needs = id === STANDS.needs;
    if (!here.length) return '';
    const start = id !== STANDS.done || here.length < DONE_FOLDED;
    const cap = capHtml(shown, id, name, needs ? countCircleHtml(COUNT_KIND.needs, here.length) : `<i>${here.length}</i>`, start);
    if (!isOpen(shown, id, start)) return cap;
    const cut = needs && here.length > ASKS_SHOWN && !isOpen(shown, ASKS_ALL);
    return cap + here.slice(0, cut ? ASKS_SHOWN : here.length).map(tab => kidHtml(shown, tab, id)).join('')
      + (cut ? `<button class="ag-link" ${foldAttributes(ASKS_ALL, false)}>${here.length - ASKS_SHOWN} more</button>` : '');
  }).join('');
}

/**
 * The news of a chat and what it started, also by the terminals they were before they were reopened, and from the
 * workspace one was moved from.
 * @param {Tab} chat @param {Tab[]} kids
 */
function newsOf(chat, kids) {
  const own = new Set(terminalsOf(chat)), nowIn = new Map([chat, ...kids].flatMap(t => terminalsOf(t).map(id => [id, t.id])));
  const noted = state.workspaces.flatMap(w => w.news ?? []).filter(one => own.has(one.chat) || nowIn.has(one.tab)).map(one => ({ ...one, tab: nowIn.get(one.tab) ?? one.tab }));
  return [...noted, ...[chat, ...kids].flatMap(stepsOf)];
}

/**
 * The workspace's rows.
 * @param {Workspace} ws
 * @param {RowHtml} rowHtml
 */
export function agenticHtml(ws, rowHtml) {
  const tabs = tabsOf(ws), front = familyInFront(tabs, ws.focusId);
  return startedFamilies(tabs).map(({ tab, children }) => {
    if (tab.id !== front?.tab.id) return rowHtml(tab, false, children, '');
    const only = onlyIn.get(ws.id) ?? null;
    /** @type {Shown} */
    const shown = { ws, chat: tab, news: newsOf(tab, children), only: children.some(t => t.id === only) ? only : null, rowHtml };
    return `${rowHtml(tab, false, [], '')}<div class="ag-tree">${groupsHtml(shown, children)}${timeLineHtml(shown)}</div>`;
  }).join('');
}

// ---- Clicks ----

/** Goes to a terminal, its chat at the prompt that was answered then. @param {Tab} tab @param {number} at */
function goTo(tab, at) {
  focusTab(tab);
  const feed = tab.compact?.el?.querySelector('.cv-feed');
  if (!at || !feed || !isCompact(tab)) return;
  const prompt = chatPrompts(tab).findLast(p => Number(p.line.at) <= at);
  if (prompt) requestAnimationFrame(() => scrollToPrompt(/** @type {HTMLElement} */ (feed), promptsIn(/** @type {HTMLElement} */ (feed))[prompt.at]));
}

/** @param {HTMLElement} el what goes somewhere @param {Workspace} ws */
function go(el, ws) {
  const id = el.getAttribute(ATTR.go) ?? '', tab = state.tabs.get(id);
  if (tab) return goTo(tab, Number(el.dataset.at ?? 0));
  const chat = familyInFront(tabsOf(ws), ws.focusId)?.tab, sent = chat?.sentPrompts?.find(s => s.id === id);
  if (chat && sent) openSent(chat, sent, undefined);
}

/** Shows what an agent did, or hides it: under its row, and alone in the time line. @param {Workspace} ws @param {string} id */
function toggleKid(ws, id) {
  const key = kidKey(id), open = !isOpen({ ws }, key);
  setFold(ws.id, key, open);
  if (open) onlyIn.set(ws.id, id); else if (onlyIn.get(ws.id) === id) onlyIn.delete(ws.id);
}

/**
 * A click on what Agentic draws; true when it was. The rest is the list's: the chat's row goes to the chat.
 * @param {MouseEvent} e
 * @param {() => void} render draws the list again
 * @param {string} controls what a row has with a click of its own
 */
export function onAgenticClick(e, render, controls) {
  const target = targetOf(e);
  const at = (/** @type {string} */ attr) => /** @type {HTMLElement | null} */ (target.closest(`[${attr}]`));
  const ws = state.workspaces.find(w => w.id === /** @type {HTMLElement | null} */ (target.closest('[data-ws]'))?.dataset.ws);
  if (!ws || !target.closest('.ag-tree')) return false;
  const choice = at(ATTR.pick), goes = at(ATTR.go), changes = at(ATTR.changes), fold = at(ATTR.fold), kid = at(ATTR.kid), by = at(ATTR.by), link = at(LINK_HREF);
  if (link) return send(PAGE.openUrl, { url: link.getAttribute(LINK_HREF) }), true;
  if (choice) {
    const ask = /** @type {HTMLElement} */ (choice.closest('.ag-ask')), tab = state.tabs.get(ask.dataset.of ?? '');
    if (tab) pick(tab, choice.getAttribute(ATTR.pick) ?? '', ask.dataset.asked ?? '');
    return true;
  }
  if (goes) return go(goes, ws), true;
  if (changes) return emit(EVENTS.openGit, { folder: state.tabs.get(changes.getAttribute(ATTR.changes) ?? '')?.worktree?.path }), true;
  if (by) return setTimeLineBy(by.getAttribute(ATTR.by)), true;
  if (at(ATTR.all)) onlyIn.delete(ws.id);
  else if (fold) setFold(ws.id, fold.getAttribute(ATTR.fold) ?? '', fold.getAttribute('aria-expanded') !== String(true));
  else if (kid && target.closest('.tab-row, .agent-line') && !target.closest(controls)) toggleKid(ws, kid.getAttribute(ATTR.kid) ?? '');
  else return false;
  render();
  return true;
}
