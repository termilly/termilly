// @ts-check
// What happened in a workspace, for Agentic's time line (js/agenticpane.js): when a chat's agents started, asked, got an
// answer, finished, were merged and closed. Noted as it happens in every workspace, so one switched to Agentic has its
// time line, and saved with the workspace: never what was said, nor a name an agent gave. Prompts and commits come from the agents' own files,
// read only for the agents Agentic shows.

import { state, on, emit, persist, wsById, EVENTS } from './store.js';
import { request } from './host.js';
import { PAGE } from './protocol.js';
import { AGENT_STATE, CONVERSATION_STEP } from './constants.js';
import { NEWS, newsBetween, withNews } from './agenticrules.js';
import { starterOf } from './focusviewrules.js';
import { agentSessionOf, savedAgentSession } from './agentsession.js';
import { startedByOf } from './closedorigin.js';
import { conversationOf } from './closedsteps.js';
import { latestReads } from './latestreads.js';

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

/** How often each terminal's agent began or ended something. @type {WeakMap<Tab, number>} */
const moved = new WeakMap();

/** The conversation of an agent on this computer that keeps a history, as it stands, or null. @param {Tab} tab @returns {import('./latestreads.js').Standing | null} */
export function conversationIn(tab) {
  const saved = tab.agent?.remote || tab.noHistory ? null : savedAgentSession(agentSessionOf(tab) ?? {});
  if (!saved) return null;
  const entry = /** @type {import('./searchresults.js').HistoryEntry} */ (/** @type {unknown} */ ({ worktree: tab.worktree, cwd: tab.cwd, startedAt: tab.startedAt, startedBy: startedByOf(tab) }));
  return { id: tab.id, session: saved.session, mark: `${saved.session} ${moved.get(tab) ?? 0}`, of: conversationOf(entry, saved) };
}

const steps = latestReads(async ({ of }) => /** @type {import('./closedsteps.js').Step[]} */ ((await request(PAGE.conversationsStepsread, { of })).found?.steps ?? []));

/** The steps the time line shows: a stop is no news. @type {Readonly<Record<string, string>>} */
const STEP_NEWS = Object.freeze({ [CONVERSATION_STEP.prompt]: NEWS.prompt, [CONVERSATION_STEP.commit]: NEWS.commit });

/**
 * The prompts and commits of a terminal's agent as last read; newer ones are read meanwhile.
 * @param {Tab} tab
 * @returns {News[]}
 */
export function stepsOf(tab) {
  const talk = conversationIn(tab);
  return (talk ? steps.of(talk) ?? [] : []).flatMap(({ kind, text, at }) =>
    (at !== null && STEP_NEWS[kind] ? [{ kind: STEP_NEWS[kind], at, text, tab: tab.id, chat: chatOf(tab), profile: tab.profile }] : []));
}
