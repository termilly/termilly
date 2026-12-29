// @ts-check
// A workspace's item in the sidebar in Agentic (research/mockups/agentic-view, E): its chat, under it the agents that chat
// started in groups, what needs the user first, then one time line of the chat and all of them. A click on an agent shows
// what it did, there and in the time line; Look inside goes to it. A workspace with more chats lists them all, and shows
// this for the one in front. The rows are the list's own (js/sidebar.js), the looks css/agentic.css.

import { state, emit, tabsOf, workOf, runningAgent, tabTitle, counted, DEFAULT_TAB_TITLE, ACTIVITY, COUNTED, EVENTS } from './store.js';
import { escapeHtml, badgeHtml, formatTime, formatWhen, BADGE_SIZE, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { focusTab } from './panes.js';
import { AGENT_STATE } from './constants.js';
import { countCircleHtml, COUNT_KIND } from './countcircles.js';
import { startedFamilies, familyInFront } from './focusviewrules.js';
import { listActivityOf } from './listactivity.js';
import { isLive, WORKER_STATE } from './workerrules.js';
import { terminalsOf, keptTerminals } from './closedorigin.js';
import { closedTerminals } from './closedterminals.js';
import { shortLine } from './promptlines.js';
import { menuOf, pick, isCompact, chatPrompts, promptsIn, scrollToPrompt } from './compact.js';
import { menuKey } from './compactcard.js';
import { choicesHtml, openSent } from './sentlines.js';
import { stepsOf } from './workspacenews.js';
import { NEWS, STANDS, standsIn, newsRows, rowKey, howMany } from './agenticrules.js';

/** @typedef {import('./agenticrules.js').News} News */
/** A terminal's row as the list draws it: under another one, what's folded under it, and what ends it. @typedef {(tab: Tab, child: boolean, folded: Tab[], end: string) => string} RowHtml */
/** What a workspace shows now. only: the agent whose news alone show. @typedef {{ ws: Workspace, chat: Tab, news: News[], only: string | null, rowHtml: RowHtml }} Shown */

/** What a click does (data-*): folds something by its key, opens an agent's news, goes to a terminal, answers a question, shows the changes. */
const ATTR = Object.freeze({ fold: 'data-ag-fold', kid: 'data-ag-kid', go: 'data-ag-go', pick: 'data-ag-pick', changes: 'data-ag-changes', all: 'data-ag-all' });
/** Folds besides the agents and the time line's rows: the time line's end, and every question. */
const MORE = Object.freeze({ time: 'time:all', asks: 'asks:all' });
const TIME = 'time';
/** Shown before "Show all" or "more". */
const TIME_SHOWN = 10;
const ASKS_SHOWN = 3;
/** Done starts folded with this many. */
const DONE_FOLDED = 4;

const GROUPS = Object.freeze([
  { id: STANDS.needs, name: 'Needs you' }, { id: STANDS.working, name: 'Working' }, { id: STANDS.idle, name: 'Idle' }, { id: STANDS.done, name: 'Done' },
]);
/** What an agent did, after its name and on a line of its own. @type {Readonly<Record<string, string>>} */
const DID = Object.freeze({
  [NEWS.start]: 'started', [NEWS.ask]: 'asked you', [NEWS.answer]: 'got an answer', [NEWS.done]: 'done', [NEWS.error]: 'failed',
  [NEWS.merged]: 'merged', [NEWS.closed]: 'closed', [NEWS.commit]: 'committed', [NEWS.prompt]: 'got a prompt',
});
const CHAT_DONE = 'Answered you';
/** What the time line counts. */
const EVENT = 'event', TERMINAL = 'terminal';
/** What a terminal that still runs is doing. @type {readonly string[]} */
const RUNS = Object.freeze([ACTIVITY.spin, ACTIVITY.percent]);

/** What the user opened (true) or folded, by workspace and key; the rest stands as it starts. @type {Map<string, boolean>} */
const folds = new Map();
/** Whose news alone show, by workspace. @type {Map<string, string>} */
const onlyIn = new Map();

const foldKey = (/** @type {string} */ ws, /** @type {string} */ key) => `${ws}/${key}`;
/** @param {Shown} shown @param {string} key @param {boolean} [start] */
const isOpen = ({ ws }, key, start = false) => folds.get(foldKey(ws.id, key)) ?? start;
const kidKey = (/** @type {string} */ id) => `kid:${id}`;
const chevron = (/** @type {boolean} */ open) => `<span class="ag-chev${open ? ' open' : ''}">${ICONS.rowChevron}</span>`;
const foldAttributes = (/** @type {string} */ key, /** @type {boolean} */ open) => `${ATTR.fold}="${escapeHtml(key)}" aria-expanded="${open}"`;
const badgeOf = (/** @type {string} */ profile) => badgeHtml(state.profiles.find(p => p.id === profile) ?? null, BADGE_SIZE.tiny);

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

// ---- The time line ----

/** @param {News} one */
const timeHtml = one => `<time title="${escapeHtml(formatWhen(one.at))}">${escapeHtml(formatTime(one.at))}</time>`;

/** Where a click on news goes: its terminal, or the chat of one closed since; null when there's none. @param {Shown} shown @param {News} one */
const reach = ({ chat }, one) => state.tabs.get(one.tab) ?? chat.sentPrompts?.find(s => s.id === one.tab && s.session) ?? null;

/** News in its own words, without whose it is. @param {Shown} shown @param {News} one */
function ownWords(shown, one) {
  const tab = state.tabs.get(one.tab);
  if (one.kind === NEWS.prompt) return shortLine(one.text ?? '', tab && !tab.agent?.remote && !tab.noHistory ? runningAgent(tab) : null);
  if (one.kind === NEWS.commit && one.text) return one.text;
  if (one.kind === NEWS.done && one.tab === shown.chat.id) return CHAT_DONE;
  const words = DID[one.kind];
  return words[0].toUpperCase() + words.slice(1);
}

/** @param {News} one */
function nameOf(one) {
  const tab = state.tabs.get(one.tab);
  if (tab) return tabTitle(tab);
  // Closed since: as History has it, and once that is cleared only what it ran.
  const entry = closedTerminals().find(e => e.id === one.tab || keptTerminals(e).includes(one.tab));
  return entry?.customName ?? entry?.name ?? state.profiles.find(p => p.id === one.profile)?.name ?? DEFAULT_TAB_TITLE;
}

/**
 * One piece of news as a row.
 * @param {Shown} shown @param {News} one
 * @param {{ text: string, did?: string, dot?: boolean, badge?: boolean, cls?: string }} how did: what it did, kept whole when its name is cut short
 */
function newsHtml(shown, one, { text, did = '', dot = true, badge = false, cls = '' }) {
  const full = one.text ? `${nameOf(one)}: ${one.text}` : `${text} ${did}`.trim();
  return `<button class="ag-event ${one.kind}${cls}" ${ATTR.go}="${escapeHtml(one.tab)}" data-at="${one.at}" title="${escapeHtml(full)}"${reach(shown, one) ? '' : ' disabled'}>`
    + `${dot ? '<i class="dot"></i>' : ''}${badge ? badgeOf(one.profile) : ''}<span class="name">${escapeHtml(text)}</span>${did ? `<span class="ag-did">${did}</span>` : ''}${timeHtml(one)}</button>`;
}

/** The same from several agents: one row that opens to theirs. @param {Shown} shown @param {News[]} row */
function togetherHtml(shown, row) {
  const key = rowKey(row), open = isOpen(shown, key), n = howMany(row);
  const who = n === 1 ? nameOf(row[0]) : counted(n, row.every(one => state.profiles.find(p => p.id === one.profile)?.startCommand) ? COUNTED.agent : TERMINAL);
  const text = `${who} ${DID[row[0].kind]}${n === 1 ? ` ${row.length} times` : ''}`;
  return `<button class="ag-event ${row[0].kind}" ${foldAttributes(key, open)}><i class="dot many"></i><span class="name">${escapeHtml(text)}</span>${timeHtml(row[0])}</button>`
    + (open ? row.map(one => newsHtml(shown, one, { text: nameOf(one), dot: false, badge: true, cls: ' in' })).join('') : '');
}

/** @param {Shown} shown @param {News[]} row */
function rowHtmlOf(shown, row) {
  if (row.length > 1) return togetherHtml(shown, row);
  const [one] = row;
  if (one.tab === shown.chat.id || shown.only) return newsHtml(shown, one, { text: ownWords(shown, one) });
  return newsHtml(shown, one, { text: nameOf(one), did: DID[one.kind], badge: true });
}

/** @param {Shown} shown */
function timeLineHtml(shown) {
  const { news, only, chat } = shown;
  // What an agent was asked is between it and the chat, unless it's the one looked at.
  const listed = news.filter(one => (only ? one.tab === only : one.tab === chat.id || one.kind !== NEWS.prompt));
  const rows = only ? listed.toSorted((a, b) => b.at - a.at).map(one => [one]) : newsRows(listed, chat.id);
  if (!news.length) return '';
  const all = isOpen(shown, MORE.time), open = isOpen(shown, TIME, true), kid = only ? state.tabs.get(only) : null;
  const head = kid ? `<button class="ag-only" ${ATTR.all} title="Show everyone’s events">${badgeOf(kid.profile)}<span class="name">${escapeHtml(tabTitle(kid))}</span>${ICONS.close}</button>` : '';
  const more = rows.length > TIME_SHOWN ? `<button class="ag-link" ${foldAttributes(MORE.time, all)}>${all ? 'Show fewer' : `Show all ${rows.length}`}</button>` : '';
  return capHtml(shown, TIME, 'Time line', `<i>${counted(listed.length, EVENT)}</i>`, true)
    + (open ? `${head}<div class="ag-line">${rows.slice(0, all ? rows.length : TIME_SHOWN).map(row => rowHtmlOf(shown, row)).join('')}</div>${more}` : '');
}

// ---- The agents ----

/** @param {Shown} shown @param {string} key @param {string} name @param {string} end @param {boolean} start */
function capHtml(shown, key, name, end, start) {
  const open = isOpen(shown, key, start);
  return `<button class="ag-cap" ${foldAttributes(key, open)}>${chevron(open)}<span>${name}</span>${end}</button>`;
}

/** What one that needs the user asks, with the buttons that answer it there. @param {Tab} tab */
function askHtml(tab) {
  const menu = menuOf(tab);
  const says = menu?.title ?? (tab.agent?.state === AGENT_STATE.error ? tab.agent.message : listActivityOf(tab)?.title) ?? '';
  const choices = menu ? choicesHtml(menu, ATTR.pick) : '';
  return `<div class="ag-ask" data-of="${escapeHtml(tab.id)}" data-asked="${menu ? escapeHtml(menuKey(menu)) : ''}">${says ? `<span>${escapeHtml(says)}</span>` : ''}<span class="ag-acts">${choices || insideHtml(tab)}</span></div>`;
}

const insideHtml = (/** @type {Tab} */ tab) => `<button class="btn small" ${ATTR.go}="${escapeHtml(tab.id)}">Look inside</button>`;

/** What an open agent did, newest first, and what it said last. @param {Shown} shown @param {Tab} tab @param {News[]} its */
function laneHtml(shown, tab, its) {
  const said = tab.agent?.state !== AGENT_STATE.working ? tab.worker?.report ?? tab.agent?.message : null;
  const changes = tab.worktree ? `<button class="btn small" ${ATTR.changes}="${escapeHtml(tab.id)}">Changes</button>` : '';
  return `<div class="ag-lane">${its.toSorted((a, b) => b.at - a.at).map(one => newsHtml(shown, one, { text: ownWords(shown, one) })).join('')}</div>`
    + `<div class="ag-more">${said ? `<p>${escapeHtml(said)}</p>` : ''}<span class="ag-acts">${insideHtml(tab)}${changes}</span></div>`;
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
    const cut = needs && here.length > ASKS_SHOWN && !isOpen(shown, MORE.asks);
    return cap + here.slice(0, cut ? ASKS_SHOWN : here.length).map(tab => kidHtml(shown, tab, id)).join('')
      + (cut ? `<button class="ag-link" ${foldAttributes(MORE.asks, false)}>${here.length - ASKS_SHOWN} more</button>` : '');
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
  const key = foldKey(ws.id, kidKey(id)), open = !folds.get(key);
  folds.set(key, open);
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
  const choice = at(ATTR.pick), goes = at(ATTR.go), changes = at(ATTR.changes), fold = at(ATTR.fold), kid = at(ATTR.kid);
  if (choice) {
    const ask = /** @type {HTMLElement} */ (choice.closest('.ag-ask')), tab = state.tabs.get(ask.dataset.of ?? '');
    if (tab) pick(tab, choice.getAttribute(ATTR.pick) ?? '', ask.dataset.asked ?? '');
    return true;
  }
  if (goes) return go(goes, ws), true;
  if (changes) return emit(EVENTS.openGit, { folder: state.tabs.get(changes.getAttribute(ATTR.changes) ?? '')?.worktree?.path }), true;
  if (at(ATTR.all)) onlyIn.delete(ws.id);
  else if (fold) folds.set(foldKey(ws.id, fold.getAttribute(ATTR.fold) ?? ''), fold.getAttribute('aria-expanded') !== String(true));
  else if (kid && target.closest('.tab-row, .agent-line') && !target.closest(controls)) toggleKid(ws, kid.getAttribute(ATTR.kid) ?? '');
  else return false;
  render();
  return true;
}
