// @ts-check
// The sub terminals in a workspace's balloon in Agentic (js/agenticpane.js): those its chat started, what needs the user
// first, and the closed ones. A click on one opens its thread under it (js/agenticthread.js).

import { state, tabTitle, workOf, runningAgent, DEFAULT_TAB_TITLE, ACTIVITY } from './store.js';
import { escapeHtml, badgeHtml, tabBadgeHtml, BADGE_SIZE, ICONS } from './ui.js';
import { AGENT_STATE } from './constants.js';
import { agentKind } from './agentkinds.js';
import { listActivityOf } from './listactivity.js';
import { isLive, WORKER_STATE } from './workerrules.js';
import { ENDED, terminalsOf, keptTerminals, startedByOf } from './closedorigin.js';
import { closedAgentsOf, conversationOf, endOf, CLOSED_ROW, END_TEXT } from './closedsteps.js';
import { missingHere, onServer } from './closedchats.js';
import { savedAgentSession } from './agentsession.js';
import { shownName } from './rename.js';
import { showsLine, fileLine } from './agentline.js';
import { placeOf } from './worktreeplace.js';
import { conversationIn } from './workspacenews.js';
import { NEWS, STANDS, standsIn } from './agenticrules.js';
import { isOpen, chevron, foldAttributes, foldHtml } from './agenticparts.js';
import { PART, shows } from './agenticshows.js';
import { threadHtml, NOW } from './agenticthread.js';

/** @typedef {import('./agenticparts.js').Shown} Shown */
/** @typedef {import('./agenticthread.js').Sub} Sub */
/** @typedef {import('./searchresults.js').HistoryEntry} HistoryEntry */

/** This many show before "more", which stands for two at least. */
const SHOWN = 5;
const ALL = 'subs:all', CLOSED = 'subs:closed';
const KEY = 'sub:';
/** The fold of a sub terminal's thread. @param {string} id */
export const subKey = id => KEY + id;
/** Whose thread a fold is; null for another. @param {string} fold */
export const subOf = fold => (fold.startsWith(KEY) ? fold.slice(KEY.length) : null);

/** What each is called, in the order they're listed. @type {Readonly<Record<string, string>>} */
export const STAND_LABEL = Object.freeze({ [STANDS.needs]: 'Needs you', [STANDS.working]: 'Working', [STANDS.idle]: 'Idle', [STANDS.done]: 'Done' });
const ORDER = Object.keys(STAND_LABEL);

/** What a terminal that still runs is doing. @type {readonly string[]} */
const RUNS = Object.freeze([ACTIVITY.spin, ACTIVITY.percent]);

/** @param {Tab} tab */
export function standOf(tab) {
  const worker = tab.worker?.state ?? '';
  return standsIn({
    needs: listActivityOf(tab)?.kind === ACTIVITY.needs || worker === WORKER_STATE.needsYou,
    failed: tab.agent?.state === AGENT_STATE.error,
    busy: RUNS.includes(workOf(tab)?.kind ?? '') || isLive(worker),
    // Looked at, an agent that finished is idle again.
    finished: !!tab.agent?.hadTurn || worker === WORKER_STATE.done || !!tab.worktree?.merged,
  });
}

/** What its agent does this moment, if it says. @param {Tab} tab */
export const doingNow = tab => (showsLine(tab) ? fileLine(tab.agent?.line ?? '') : '');

// ---- One as its thread needs it ----

/** How a terminal stands, as its thread's last step. @param {Tab} tab @param {string} stand @param {number | null} at */
function endNow(tab, stand, at) {
  if (stand === STANDS.done && tab.worktree?.merged) return { dot: ENDED.merged, text: END_TEXT[ENDED.merged], at };
  if (stand === STANDS.done && tab.worker?.report) return { dot: ENDED.reported, text: END_TEXT[ENDED.reported], at };
  if (stand === STANDS.done) return { dot: ENDED.reported, text: STAND_LABEL[stand], at };
  return { dot: NOW, text: (stand === STANDS.working && doingNow(tab)) || STAND_LABEL[stand], at: null };
}

/** @param {Shown} shown @param {Tab} tab @param {string} stand @returns {Sub} */
function subOfTab({ news }, tab, stand) {
  // Only the newest news is kept: one that finished long ago was last heard of then.
  const done = stand === STANDS.done ? news.findLast(one => one.tab === tab.id && one.kind === NEWS.done)?.at ?? tab.agent?.at ?? null : null;
  const talk = conversationIn(tab), begun = tab.startedFrom?.at ?? tab.startedAt;
  return {
    id: tab.id, ids: [tab.id], tab, agent: tab.agent?.remote || tab.noHistory ? null : runningAgent(tab), from: startedByOf(tab)?.name ?? null, begun,
    talk: talk && { ...talk, repo: tab.worktree?.repo ?? tab.cwd ?? null }, missing: '',
    end: endNow(tab, stand, done), took: done !== null ? done - begun : stand === STANDS.idle || stand === STANDS.done ? 0 : Date.now() - begun,
  };
}

/** @param {HistoryEntry} entry @returns {Sub} */
function subOfEntry(entry) {
  const saved = onServer(entry) ? null : savedAgentSession(entry), end = endOf(entry);
  return {
    id: entry.id, ids: keptTerminals(entry), tab: null, agent: entry.noHistory ? null : saved?.kind ?? null, from: entry.startedBy?.name ?? null, begun: entry.startedAt ?? null,
    // Closed, it says nothing new.
    talk: saved && { id: entry.id, session: saved.session, mark: entry.id, of: conversationOf(entry, saved), repo: entry.worktree?.repo ?? entry.cwd ?? null },
    missing: missingHere(entry), end: { dot: end.kind, text: end.text, at: entry.closedAt }, took: entry.startedAt ? entry.closedAt - entry.startedAt : 0,
  };
}

// ---- The rows ----

/** @param {string} branch */
const treeHtml = branch => `<span class="ag-sub-tree">${ICONS.worktreeMark}<span title="${escapeHtml(branch)}">${escapeHtml(branch)}</span></span>`;

/**
 * @param {Shown} shown
 * @param {{ id: string, name: string, badge: string, branch: string | null, whose: string, state?: string, cls?: string, sub: () => Sub }} row whose: the attribute that says which terminal it is, for its menu
 */
function rowHtml(shown, { id, name, badge, branch, whose, state: stand = '', cls = '', sub }) {
  const key = subKey(id), open = isOpen(shown, key);
  return `<div class="ag-sub${open ? ' open' : ''}${cls}"><button class="ag-sub-head" ${whose} ${foldAttributes(key, open)}><span class="ag-sub-row">${badge}<span class="name" title="${escapeHtml(name)}">${escapeHtml(name)}</span>${chevron(open)}`
    + `${stand}</span>${branch && shows(shown.ws, PART.tree) ? treeHtml(branch) : ''}</button>${open ? threadHtml(shown, sub()) : ''}</div>`;
}

/** @param {Shown} shown @param {Tab} tab @param {string} stand */
function tabHtml(shown, tab, stand) {
  const { inWorktree, branch } = placeOf(tab);
  return rowHtml(shown, {
    id: tab.id, name: shownName(tab), badge: tabBadgeHtml(tab, BADGE_SIZE.tiny), branch: inWorktree ? branch : null, whose: `data-tab="${escapeHtml(tab.id)}"`,
    // Working is what most do, so it goes unsaid.
    state: stand === STANDS.working ? '' : `<small class="${stand}">${STAND_LABEL[stand]}</small>`,
    cls: shown.ws.focusId === tab.id ? ' front' : '', sub: () => subOfTab(shown, tab, stand),
  });
}

/** @param {Shown} shown @param {HistoryEntry} entry */
const entryHtml = (shown, entry) => rowHtml(shown, {
  id: entry.id, name: entry.customName ?? entry.name ?? DEFAULT_TAB_TITLE, branch: entry.worktree?.branch ?? null, whose: `${CLOSED_ROW}="${escapeHtml(entry.id)}"`, cls: ' was', sub: () => subOfEntry(entry),
  badge: badgeHtml(entry.agentKind ? { icon: agentKind(entry.agentKind).icon } : state.profiles.find(p => p.id === entry.profile) ?? null, BADGE_SIZE.tiny),
});

/** The terminals the chat started. @param {Shown} shown @param {Tab[]} kids */
export function subsHtml(shown, kids) {
  const all = kids.map(tab => ({ tab, stand: standOf(tab) })).sort((a, b) => ORDER.indexOf(a.stand) - ORDER.indexOf(b.stand));
  const long = all.length > SHOWN + 1, whole = isOpen(shown, ALL);
  return (long && !whole ? all.slice(0, SHOWN) : all).map(({ tab, stand }) => tabHtml(shown, tab, stand)).join('')
    + (long ? `<button class="ag-fold" ${foldAttributes(ALL, whole)}>${whole ? 'Show less' : `${all.length - SHOWN} more`}</button>` : '');
}

/** Those it started that were closed, latest first. @param {Shown} shown @param {Tab[]} kids */
export function closedSubsHtml(shown, kids) {
  const closed = closedAgentsOf([shown.chat, ...kids].flatMap(terminalsOf)), open = isOpen(shown, CLOSED);
  if (!closed.length) return '';
  return foldHtml(CLOSED, open, `Closed ${closed.length}`) + (open ? closed.map(entry => entryHtml(shown, entry)).join('') : '');
}

/** What a terminal asks or failed with is called. @param {Tab} tab */
export const needsTitle = tab => `${tabTitle(tab)} ${tab.agent?.state === AGENT_STATE.error ? 'failed' : 'needs you'}`;
