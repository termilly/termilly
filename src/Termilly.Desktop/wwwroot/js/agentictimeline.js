// @ts-check
// Agentic's time line (research/mockups/agentic-time-line): what a chat and its agents did, newest first. By agent (A), a
// group for each with its name once, or by time (C), in the order it happened with a line beside the rows of each agent.
// Git's news has GitHub's mark, the rest its agent's icon. Its looks are css/agentictimeline.css.

import { state, emit, persist, runningAgent, shownAgent, tabTitle, counted, DEFAULT_TAB_TITLE, EVENTS } from './store.js';
import { escapeHtml, badgeHtml, tabBadgeHtml, formatTime, formatWhen, BADGE_SIZE, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { AGENTS, agentKind } from './agentkinds.js';
import { keptTerminals } from './closedorigin.js';
import { closedTerminals } from './closedterminals.js';
import { shortLine } from './promptlines.js';
import { shortBranch } from './worktreeplacerules.js';
import { smallPixelIconOfRows } from './pixelicon.js';
import { NEWS, isGit, newestFirst, newsByAgent, repeats, lanesOf } from './agenticrules.js';
import { ATTR, EVENT, isOpen, chevron, foldAttributes, capHtml } from './agenticparts.js';

/** @typedef {import('./agenticrules.js').News} News */
/** @typedef {import('./agenticparts.js').Shown} Shown */
/** What an agent's name and icon are looked up from: the chat that started it. @typedef {Pick<Shown, 'chat'>} Whose */

const TIME = 'time';
/** The fold of the time line's end. */
const TIME_ALL = 'time:all';
/** Shown before "Show all". */
const TIME_SHOWN = 10;
/** By agent, this many of the newest groups start open. */
const GROUPS_OPEN = 3;

/** What an agent did, after its name and on a line of its own. @type {Readonly<Record<string, string>>} */
const DID = Object.freeze({
  [NEWS.start]: 'started', [NEWS.ask]: 'asked you', [NEWS.answer]: 'got an answer', [NEWS.done]: 'done', [NEWS.error]: 'failed',
  [NEWS.merged]: 'merged', [NEWS.closed]: 'closed', [NEWS.commit]: 'committed', [NEWS.prompt]: 'got a prompt',
});
const CHAT_DONE = 'Answered you';

const inCapital = (/** @type {string} */ words) => words && words[0].toUpperCase() + words.slice(1);

// ---- Whose it is ----

/** What is known of whose news one drawing shows: looked up once each, for every row asks. @type {WeakMap<Whose, Map<string, ReturnType<typeof lookUp>>>} */
const known = new WeakMap();

/** @param {Whose} shown @param {string} id */
const lookUp = ({ chat }, id) => ({
  tab: state.tabs.get(id),
  entry: state.tabs.has(id) ? undefined : closedTerminals().find(e => e.id === id || keptTerminals(e).includes(id)),
  sent: chat.sentPrompts?.find(s => s.id === id),
});

/** What is known of an agent, also of one closed since: History's entry of it, and its prompt as its chat sent it. @param {Whose} shown @param {string} id */
function knownOf(shown, id) {
  const here = known.get(shown) ?? new Map(), found = here.get(id) ?? lookUp(shown, id);
  known.set(shown, here.set(id, found));
  return found;
}

/** Whether a name is only an agent's or a shell's, so it says nothing of the task. @param {string} name */
const saysNothing = name => Object.values(AGENTS).some(kind => kind.name === name) || state.profiles.some(p => p.name === name);

/**
 * The name of whose news it is. One that goes only by its agent's name is called by its prompt, else by its branch.
 * @param {Whose} shown @param {{ tab: string, profile: string }} whose
 */
export function nameOf(shown, whose) {
  const { tab, entry, sent } = knownOf(shown, whose.tab);
  const names = [tab ? tabTitle(tab) : null, entry?.customName, entry?.name, sent?.name].filter(name => !!name);
  const task = names.find(name => !saysNothing(name ?? ''));
  if (task) return task;
  if (sent?.prompt && !sent.how) return shortLine(sent.prompt, null);
  const branch = tab?.worktree?.branch ?? entry?.worktree?.branch ?? sent?.branch;
  if (branch) return inCapital(shortBranch(branch).replaceAll('-', ' '));
  return names[0] ?? state.profiles.find(p => p.id === whose.profile)?.name ?? DEFAULT_TAB_TITLE;
}

/** GitHub's mark for git's news, else its agent's icon. @param {Shown} shown @param {News} one */
const iconHtml = (shown, one) => (isGit(one.kind) ? `<span class="ag-git">${ICONS.github}</span>` : agentIconHtml(shown, one));

/** The icon of an agent, as it was when it has closed. @param {Whose} shown @param {{ tab: string, profile: string }} one */
export function agentIconHtml(shown, one) {
  const { tab, entry, sent } = knownOf(shown, one.tab);
  const kind = entry?.agentKind ?? sent?.agent;
  // Once its agent has exited, a terminal's own icon is its shell's.
  if (tab && (shownAgent(tab) || !kind)) return tabBadgeHtml(tab, BADGE_SIZE.tiny);
  return badgeHtml(kind ? { icon: agentKind(kind).icon } : state.profiles.find(p => p.id === one.profile) ?? null, BADGE_SIZE.tiny);
}

// ---- A piece of news ----

/** @param {News} one */
const timeHtml = one => `<time title="${escapeHtml(formatWhen(one.at))}">${escapeHtml(formatTime(one.at))}</time>`;

/** Whether a click on news leads somewhere: to its terminal, or to the chat of one closed since. @param {Whose} shown @param {{ tab: string }} one */
export const leads = ({ chat }, one) => state.tabs.has(one.tab) || !!chat.sentPrompts?.some(s => s.id === one.tab && s.session);

/** A prompt in short. @param {News} one */
export function promptWords(one) {
  const tab = state.tabs.get(one.tab);
  return shortLine(one.text ?? '', tab && !tab.agent?.remote && !tab.noHistory ? runningAgent(tab) : null);
}

/** News in its own words, without whose it is. @param {Shown} shown @param {News} one */
function ownWords(shown, one) {
  if (one.kind === NEWS.prompt) return promptWords(one);
  if (one.kind === NEWS.commit && one.text) return one.text;
  return one.kind === NEWS.done && one.tab === shown.chat.id ? CHAT_DONE : inCapital(DID[one.kind]);
}

/**
 * One piece of news as a row.
 * @param {Shown} shown @param {News} one
 * @param {{ text?: string, did?: string, before?: string, cls?: string, attributes?: string }} [how] did: what it did, kept whole when its
 *   name is cut short; before: what stands before its icon
 */
function newsHtml(shown, one, { text = ownWords(shown, one), did = '', before = '', cls = '', attributes = '' } = {}) {
  const full = `${nameOf(shown, one)}: ${one.text || (did || text)}`;
  return `<button class="ag-event ${one.kind}${cls}" ${ATTR.go}="${escapeHtml(one.tab)}" data-at="${one.at}"${attributes} title="${escapeHtml(full)}"${leads(shown, one) ? '' : ' disabled'}>`
    + `${before}<span class="ag-icon">${iconHtml(shown, one)}</span><span class="name">${escapeHtml(text)}</span>${did ? `<span class="ag-did">${did}</span>` : ''}${timeHtml(one)}</button>`;
}

/** What one agent did, newest first, its icons on one line. @param {Shown} shown @param {News[]} news */
export const agentNewsHtml = (shown, news) => `<div class="ag-lane">${repeats(newestFirst(news)).map(row =>
  newsHtml(shown, row[0], row.length > 1 ? { text: `${ownWords(shown, row[0])} ${row.length} times` } : {})).join('')}</div>`;

// ---- By agent ----

/** An agent's news under its name. Folded, it says how it went: that it was closed says nothing. @param {Shown} shown @param {News[]} its @param {boolean} start */
function groupHtml(shown, its, start) {
  const key = `by:${its[0].tab}`, open = isOpen(shown, key, start), came = its.find(one => one.kind !== NEWS.closed) ?? its[0];
  const name = escapeHtml(nameOf(shown, its[0]));
  const end = open ? '' : `<span class="ag-came ${came.kind}">${iconHtml(shown, came)}${inCapital(DID[came.kind])}</span>${timeHtml(its[0])}`;
  return `<div class="ag-group"><button class="ag-group-head" ${foldAttributes(key, open)} title="${name}">${chevron(open)}<span class="name">${name}</span>${end}</button>${open ? agentNewsHtml(shown, its) : ''}</div>`;
}

/** @param {Shown} shown @param {News[]} listed @param {boolean} all */
function byAgentHtml(shown, listed, all) {
  const groups = newsByAgent(listed, shown.chat.id), agents = groups.filter(([one]) => one.tab !== shown.chat.id);
  const rows = groups.slice(0, all ? groups.length : TIME_SHOWN).map(its =>
    (its[0].tab === shown.chat.id ? newsHtml(shown, its[0]) : groupHtml(shown, its, agents.indexOf(its) < GROUPS_OPEN)));
  return { html: rows.join(''), count: groups.length };
}

// ---- By time ----

/** The agents' lines: as many beside each other at most, how far apart, and where the first is. */
const LANES = Object.freeze({ most: 5, step: 10, first: 8.5, stop: 3, height: 24, end: 6 });
/** The agent whose rows are lit, for the pointer is on one of them. @type {string | null} */
let lit = null;
const OF = 'data-ag-of', LIT = 'lit';

/**
 * What draws the lines beside a row, and the row's own stop.
 * @param {Map<string, import('./agenticrules.js').Lane>} lanes
 */
function linesOf(lanes) {
  const { step, first, stop, height, end } = LANES, middle = height / 2;
  const x = (/** @type {number} */ lane) => first + lane * step;
  const taken = [...lanes.values()].flatMap(l => (l.lane === null ? [] : [{ ...l, lane: l.lane }]));
  const width = first + Math.max(0, ...taken.map(l => l.lane)) * step + end, long = taken.filter(l => l.from !== l.to);
  return (/** @type {News} */ one, /** @type {number} */ i) => {
    const lines = long.filter(l => l.from <= i && i <= l.to).map(l => `<path d="M${x(l.lane)} ${l.from === i ? middle : 0}V${l.to === i ? middle : height}"/>`).join('');
    const own = lanes.get(one.tab)?.lane ?? null;
    return `<svg class="ag-lines" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${lines}${own === null ? '' : `<circle cx="${x(own)}" cy="${middle}" r="${stop}"/>`}</svg>`;
  };
}

/** @param {Shown} shown @param {News[]} listed @param {boolean} all */
function byTimeHtml(shown, listed, all) {
  const rows = newestFirst(listed), lanes = lanesOf(rows, shown.chat.id, LANES.most), linesHtml = linesOf(lanes);
  const html = rows.slice(0, all ? rows.length : TIME_SHOWN).map((one, i) => {
    const before = linesHtml(one, i), lane = lanes.get(one.tab);
    if (!lane) return newsHtml(shown, one, { before });
    // Its name is on its newest row; without a line of its own, on every one.
    const named = lane.from === i || lane.lane === null;
    return newsHtml(shown, one, { before, cls: `${named ? ' named' : ''}${one.tab === lit ? ` ${LIT}` : ''}`, attributes: ` ${OF}="${escapeHtml(one.tab)}"`,
      ...(named ? { text: nameOf(shown, one), did: DID[one.kind] } : {}) });
  }).join('');
  return { html: `<div class="ag-by-time">${html}</div>`, count: rows.length };
}

/**
 * The pointer or the keyboard is on a row of the list: all rows of its agent light up. Anywhere else, none.
 * @param {Event} e
 */
export function lightAgent(e) {
  const list = /** @type {HTMLElement} */ (e.currentTarget);
  // Out of the list, the keyboard goes to what isn't in it.
  const on = e instanceof FocusEvent && e.type === 'focusout' ? /** @type {Element | null} */ (e.relatedTarget) : targetOf(e);
  const of = on?.closest?.(`[${OF}]`)?.getAttribute(OF) ?? null;
  if (of === lit) return;
  lit = of;
  for (const row of list.querySelectorAll(`[${OF}]`)) row.classList.toggle(LIT, row.getAttribute(OF) === of);
}

// ---- The time line ----

/** The two ways it stands. */
const BY = Object.freeze({ agent: 'agent', time: 'time' });
const shownBy = () => (state.sidebar.agenticByTime ? BY.time : BY.agent);
const WAYS = Object.freeze([
  { by: BY.agent, title: 'By agent', icon: smallPixelIconOfRows(['', '###########', '#.........#', '#.#######.#', '#.........#', '###########', '', '###########', '#.........#', '###########']) },
  { by: BY.time, title: 'By time', icon: smallPixelIconOfRows(['', '###........', '#.#.#######', '###........', '.#.........', '###........', '#.#.#######', '###........', '.#.........', '###.#######']) },
]);
const switchHtml = () => `<span class="ag-switch" role="group">${WAYS.map(({ by, title, icon }) =>
  `<button ${ATTR.by}="${by}" class="${shownBy() === by ? 'on' : ''}" aria-pressed="${shownBy() === by}" title="${title}">${icon}</button>`).join('')}</span>`;

/** Shows the time line the other way, in every workspace. @param {string | null} by */
export function setTimeLineBy(by) {
  state.sidebar.agenticByTime = by === BY.time || undefined;
  persist();
  emit(EVENTS.sidebar);
}

/** The agent whose news alone show, and the way back to everyone's. @param {Shown} shown @param {Tab} kid */
const onlyHtml = (shown, kid) => `<button class="ag-only" ${ATTR.all} title="Show everyone’s events">${tabBadgeHtml(kid, BADGE_SIZE.tiny)}<span class="name">${escapeHtml(nameOf(shown, { tab: kid.id, profile: kid.profile }))}</span>${ICONS.close}</button>`;

/** @param {Shown} shown */
export function timeLineHtml(shown) {
  const { news, only, chat } = shown;
  if (!news.length) return '';
  // What an agent was asked is between it and the chat, unless it's the one looked at.
  const listed = news.filter(one => (only ? one.tab === only : one.tab === chat.id || one.kind !== NEWS.prompt));
  const open = isOpen(shown, TIME, true), kid = only ? state.tabs.get(only) : null;
  const head = `<div class="ag-time-head">${capHtml(shown, TIME, 'Time line', `<i>${counted(listed.length, EVENT)}</i>`, true)}${open && !kid ? switchHtml() : ''}</div>`;
  if (!open) return head;
  if (kid) return `${head}${onlyHtml(shown, kid)}<div class="ag-line">${agentNewsHtml(shown, listed)}</div>`;
  const all = isOpen(shown, TIME_ALL), { html, count } = (shownBy() === BY.time ? byTimeHtml : byAgentHtml)(shown, listed, all);
  const more = count > TIME_SHOWN ? `<button class="ag-link" ${foldAttributes(TIME_ALL, all)}>${all ? 'Show fewer' : `Show all ${count}`}</button>` : '';
  return `${head}<div class="ag-line">${html}</div>${more}`;
}
