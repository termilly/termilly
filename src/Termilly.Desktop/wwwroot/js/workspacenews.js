// @ts-check
// What happened in a workspace, for Agentic's time line (js/agenticpane.js): when a chat's agents started, asked, got an
// answer, finished, were merged and closed. Noted as it happens in every workspace, so one switched to Agentic has its
// time line, and saved with the workspace: never what was said, nor a name an agent gave. Prompts and commits come from the agents' own files,
// read only for the agents Agentic shows.

import { state, on, emit, persist, wsById, EVENTS } from './store.js';
import { request } from './host.js';
import { PAGE } from './protocol.js';
import { AGENT_STATE, CONVERSATION_STEP } from './constants.js';
import { NEWS, newsBetween, beganBetween, withNews } from './agenticrules.js';
import { starterOf } from './focusviewrules.js';
import { agentSessionOf, savedAgentSession } from './agentsession.js';
import { startedByOf } from './closedorigin.js';
import { conversationOf } from './closedsteps.js';

/** @typedef {import('./agenticrules.js').News} News */
/** @typedef {import('./agenticrules.js').Standing} Standing */

/** How each terminal stood when last looked at. @type {WeakMap<Tab, Standing>} */
const stood = new WeakMap();
/** The started terminals whose start is noted. @type {WeakSet<Tab>} */
const begun = new WeakSet();

/** The terminal it all started from: its own when nobody started it. @param {Tab} tab */
function chatOf(tab) {
  const seen = new Set([tab.id]);
  for (let at = starterOf(tab); at && !seen.has(at); at = starterOf(state.tabs.get(at) ?? {})) seen.add(at);
  return [...seen].at(-1) ?? tab.id;
}

/** @param {Tab} tab @param {string} kind @param {number} [at] */
function note(tab, kind, at = Date.now()) {
  const ws = wsById(tab.wsId);
  // A team run has a page of its own, and nothing is kept of a terminal without history.
  if (!ws || ws.remote || tab.team || tab.virtual || tab.noHistory) return;
  ws.news = withNews(ws.news, { kind, at, tab: tab.id, chat: chatOf(tab), profile: tab.profile });
  persist();
  emit(EVENTS.sidebar);
}

/**
 * A terminal another one started: its start is news once. Brought back at Termilly's start, or reopened (it was started
 * before this terminal was), it was then.
 * @param {Tab} tab
 */
function noteStart(tab) {
  if (begun.has(tab) || !starterOf(tab)) return;
  begun.add(tab);
  const at = tab.startedFrom?.at ?? tab.startedAt;
  if (!tab.restored && at >= tab.startedAt) note(tab, NEWS.start, at);
}

/** Notes what became of a terminal since the last look. @param {Tab} tab */
function look(tab) {
  noteStart(tab);
  /** @type {Standing} */
  const now = { state: tab.agent?.heldDone ? AGENT_STATE.working : tab.agent?.state ?? null, merged: tab.worktree?.merged?.commit ?? null };
  const before = stood.get(tab) ?? { state: null, merged: now.merged };
  stood.set(tab, now);
  const kind = newsBetween(before, now);
  if (kind) note(tab, kind);
  // Its first round began with its start.
  else if (beganBetween(before, now) && wsById(tab.wsId)?.news?.findLast(one => one.tab === tab.id)?.kind !== NEWS.start) note(tab, NEWS.again);
  // A prompt goes in as a turn starts, its commits come until it ends.
  if (before.state !== now.state) moved.set(tab, (moved.get(tab) ?? 0) + 1);
}

for (const event of [EVENTS.agent, EVENTS.tab]) on(event, (/** @type {Tab | undefined} */ tab) => { if (tab && state.tabs.has(tab.id)) look(tab); });
on(EVENTS.workspaces, () => { for (const tab of state.tabs.values()) noteStart(tab); });
on(EVENTS.tabClosed, (/** @type {Tab | undefined} */ tab) => {
  if (!tab || !starterOf(tab)) return;
  // Merged and closed in one go, the merge is news too.
  look(tab);
  note(tab, NEWS.closed);
});

// ---- Prompts and commits, from the agents' files ----

/** The agent has written down its prompt by then; it also keeps the reads of a busy agent apart. */
const READ_AFTER_MS = 1500;
/** How often each terminal's agent began or ended something. @type {WeakMap<Tab, number>} */
const moved = new WeakMap();
/** What was read of each: of which conversation, when, and whether a read is on its way. @type {WeakMap<Tab, { session: string, mark: string, reading: boolean, steps: import('./closedsteps.js').Step[] }>} */
const read = new WeakMap();

/** The conversation of an agent on this computer that keeps a history, or null. @param {Tab} tab */
const savedOf = tab => (tab.agent?.remote || tab.noHistory ? null : savedAgentSession(agentSessionOf(tab) ?? {}));

/** Reads a terminal's prompts and commits unless they're as new as its agent. @param {Tab} tab @param {import('./agentsession.js').AgentSessionToResume} saved */
function readSoon(tab, saved) {
  const mark = `${saved.session} ${moved.get(tab) ?? 0}`;
  const had = read.get(tab);
  if (had?.reading || had?.mark === mark) return;
  const now = { session: saved.session, mark, reading: true, steps: had?.session === saved.session ? had.steps : [] };
  read.set(tab, now);
  setTimeout(async () => {
    const entry = /** @type {import('./searchresults.js').HistoryEntry} */ (/** @type {unknown} */ ({ worktree: tab.worktree, cwd: tab.cwd, startedAt: tab.startedAt, startedBy: startedByOf(tab) }));
    const answer = await request(PAGE.conversationsStepsread, { of: conversationOf(entry, saved) });
    now.reading = false;
    now.steps = answer.found?.steps ?? [];
    emit(EVENTS.sidebar);
  }, had ? READ_AFTER_MS : 0);
}

/** The steps that are news. @type {Readonly<Record<string, string>>} */
const STEP_NEWS = Object.freeze({ [CONVERSATION_STEP.prompt]: NEWS.prompt, [CONVERSATION_STEP.commit]: NEWS.commit, [CONVERSATION_STEP.stopped]: NEWS.stopped });

/**
 * The prompts and commits of a terminal's agent as last read; newer ones are read meanwhile.
 * @param {Tab} tab
 * @returns {News[]}
 */
export function stepsOf(tab) {
  const saved = savedOf(tab);
  if (!saved) return [];
  readSoon(tab, saved);
  const known = read.get(tab);
  // Of a conversation before this one, still being read: not its prompts.
  return (known?.session === saved.session ? known.steps : []).flatMap(({ kind, text, at }) =>
    (at !== null && STEP_NEWS[kind] ? [{ kind: STEP_NEWS[kind], at, text, tab: tab.id, chat: chatOf(tab), profile: tab.profile }] : []));
}
