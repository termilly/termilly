// @ts-check
// A chat's prompts that went to new agents (js/nextprompt.js picks that): each opens a terminal in a new worktree, with
// the same agent, which knows this conversation (a copy of it) or only the prompt. The agent here isn't told and works
// on. The chat keeps what it sent (tab.sentPrompts), and the new terminal where it came from (tab.startedFrom): js/sentlines.js
// shows both. Closing the new terminal leaves its line here, and a merge is told to the agent here with its next prompt.

import { state, on, emit, persist, runningAgent, tabTitle, wsById, EVENTS } from './store.js';
import { newTab, focusTab, focusedTab, renderWorkspace } from './panes.js';
import { agentKind } from './agentkinds.js';
import { agentSessionOf } from './agentsession.js';
import { repoOf, tabFolder } from './gitstatus.js';
import { markWorktree } from './worktree.js';
import { makeWorktree, setUpWorktree, worktreesFull, keepPrompt, startsWith, START_WAIT_MS, NOT_THERE } from './worktreemake.js';
import { SETUP_END } from './worktreesetup.js';
import { firstGuides, typesGuides } from './guides.js';
import { typedWithGuides } from './guiderules.js';
import { terminalReady } from './together.js';
import { AGENT_STATE } from './constants.js';
import { AFTER, KNOWS, fromBranch } from './nextpromptrules.js';

/** How many sent prompts a chat keeps, and how much of each: its line shows it. */
const MOST_KEPT = 50;
const PROMPT_LENGTH = 2000;

/** Chats with a prompt on its way to a new worktree: the next one waits it out. @type {WeakSet<Tab>} */
const sending = new WeakSet();
/** The new terminals whose agent hasn't got its prompt yet. @type {Set<string>} */
const starting = new Set();

/** The conversation each other terminal was last looked for by. @type {WeakMap<Tab, string>} */
const looked = new WeakMap();
/** The terminals whose work was seen merged: only there does no merge mean it was undone. @type {WeakSet<Tab>} */
const seenMerged = new WeakSet();
/** What each line showed of its agent when it was last drawn. @type {WeakMap<SentPrompt, string>} */
const shown = new WeakMap();

/** Whether a prompt of this chat's is on its way to a new worktree. @param {Tab} tab */
export const isSendingAway = tab => sending.has(tab);
/** Whether a sent prompt's agent hasn't got it yet. @param {{ id: string }} sent it, or its terminal */
export const isStartingOn = sent => starting.has(sent.id);

/** What to send with a prompt; copied: what the user gets to paste when it doesn't get there. @typedef {{ knows: string, copyFiles: boolean, copied?: string }} Along */
/** How sending went: what kept it from going, null when the user took it back. @typedef {{ sent: boolean, problem: string | null }} SentAway */

/**
 * Sends a chat's prompt to a new agent in a worktree made for it. Resolves once the new terminal is open; the agent gets
 * the prompt when it's ready (`type` sends it as its box would).
 * @param {Tab} tab
 * @param {string} prompt
 * @param {Along} along
 * @param {(tab: Tab, prompt: string) => Promise<boolean>} type whether it went
 * @returns {Promise<SentAway>}
 */
export async function sendToNewAgent(tab, prompt, along, type) {
  sending.add(tab);
  try {
    return await send(tab, prompt, along, type);
  } finally {
    sending.delete(tab);
  }
}

/**
 * @param {Tab} tab
 * @param {string} prompt
 * @param {Along} along
 * @param {(tab: Tab, prompt: string) => Promise<boolean>} type whether it went
 * @returns {Promise<SentAway>}
 */
async function send(tab, prompt, along, type) {
  const agent = runningAgent(tab);
  // This conversation, whatever the agent here goes on to while the worktree is made.
  const session = along.knows === KNOWS.conversation ? agentSessionOf(tab)?.agentSession ?? null : null;
  const { place, problem } = await worktreeBeside(tab, prompt, along.copyFiles, along.copied);
  if (!place) return { sent: false, problem };
  if (place.end === SETUP_END.closed) return { sent: true, problem: null };
  const next = openNew(tab, place, { agent, session });
  noteSent(tab, next, { prompt, agent });
  void deliver(tab, next, prompt, type, along.copied ?? prompt);
  return { sent: true, problem: null };
}

/** A worktree made beside a chat: the branch it started from, and how its set-up ended. @typedef {{ made: { repo: string, path: string, branch: string }, base: string | null, end: string }} Beside */

/**
 * Makes a worktree for an agent started from a chat, and sets it up.
 * @param {Tab} tab the chat
 * @param {string} prompt names its branch
 * @param {boolean} copyFiles whether the uncommitted files here come along
 * @param {string} [copied] what's copied for the user when the chat is closed meanwhile
 * @returns {Promise<{ place: Beside | null, problem: string | null }>} no place and no problem: the user took the worktree back
 */
export async function worktreeBeside(tab, prompt, copyFiles, copied) {
  const full = worktreesFull();
  if (full) return { place: null, problem: full };
  const here = tabFolder(tab);
  const base = repoOf(here)?.branch ?? null;
  // Beside the repository's own folder, not beside this chat's worktree, which may go before the new one does.
  const made = await makeWorktree(base && tab.worktree ? tab.worktree.repo : here, prompt, base, copyFiles ? here : null);
  if (!made.ok) return { place: null, problem: `The worktree couldn’t be made: ${made.message}` };
  const own = tab.worktree?.branch === base ? tab.worktree : null;
  const end = await setUpWorktree(tab, made, prompt, copied);
  // This chat's branch may have got its task's name meanwhile (js/worktreeopen.js).
  return { place: end === SETUP_END.remove ? null : { made, base: own?.branch ?? base, end }, problem: null };
}

/**
 * Opens the new agent's terminal in its worktree; the keyboard stays where it was, unless After sending goes there.
 * @param {Tab} tab the chat it's sent from
 * @param {Beside} place
 * @param {{ agent: string | null, session: string | null }} how session: the conversation it's given; null for none
 * @returns {Tab}
 */
function openNew(tab, place, { agent, session }) {
  const copy = session ? agentKind(agent).fork?.(session) : null;
  return openStarted(tab, { profile: tab.profile, cwd: place.made.path, command: copy ?? startsWith(tab.profile, agent), place, goes: goesAlong(tab) },
    { branch: fromBranch(place.base), knows: copy ? KNOWS.conversation : KNOWS.prompt });
}

/** Whether the user goes to an agent started from this chat: After sending says so, and they are in it. @param {Tab} tab */
const goesAlong = tab => state.settings.agents.afterSending === AFTER.go && focusedTab() === tab;

/**
 * Opens the terminal of an agent started from a chat.
 * @param {Tab} tab the chat
 * @param {{ profile: string, cwd: string | null, command: string | null, name?: string | null, env?: Record<string, string> | null, place?: Beside | null, goes: boolean }} start
 *   place: the worktree made for it; goes: the user goes there, else what they use stays in front
 * @param {Omit<NonNullable<Tab['startedFrom']>, 'parent' | 'name' | 'at'>} from
 * @returns {Tab}
 */
export function openStarted(tab, { profile, cwd, command, name = null, env = null, place = null, goes }, from) {
  const inUse = focusedTab();
  const ws = wsById(tab.wsId);
  const shownThere = ws?.focusId ?? null;
  const opened = newTab({ wsId: tab.wsId, profile, cwd, command, name, env, behind: !goes });
  const next = place ? markWorktree(opened, place.made) : opened;
  if (place && next.worktree) Object.assign(next.worktree, { firstWords: true }, place.base ? { base: place.base } : {});
  next.startedFrom = { parent: tab.id, name: tabTitle(tab), at: Date.now(), ...from };
  if (!goes) leaveInFront(ws, shownThere, inUse);
  return next;
}

/**
 * The terminal in use stays so, and a workspace out of sight shows what it showed.
 * @param {Workspace | null | undefined} ws the workspace the new terminal opened in
 * @param {string | null} shownThere
 * @param {Tab | null} inUse
 */
export function leaveInFront(ws, shownThere, inUse) {
  if (ws && ws.id !== state.activeId) {
    ws.focusId = shownThere;
    renderWorkspace(ws);
  } else if (inUse) focusTab(inUse);
}

/**
 * Keeps a prompt as sent, in its chat; a copy made from it, or its hand-over, stands there the same way.
 * @param {Tab} tab
 * @param {Tab} next
 * @param {{ prompt: string, agent: string | null, how?: string, at?: number, branch?: string }} what how: one of HOW
 *   (js/handoverrules.js), none for a prompt; at: where it stands in the chat, when that isn't its end
 */
export function noteSent(tab, next, { prompt, agent, how, at = Date.now(), branch = '' }) {
  starting.add(next.id);
  const kept = tab.sentPrompts ?? [];
  // Two from the same place in the chat: each needs a time of its own, which its line is known by.
  while (kept.some(s => s.at === at)) at -= 1;
  /** @type {SentPrompt} */
  const sent = { id: next.id, prompt: prompt.slice(0, PROMPT_LENGTH), at, agent: agent ?? '', name: tabTitle(next), branch: next.worktree?.branch ?? branch, ...(how ? { how } : {}) };
  // The oldest goes, but none pinned beside the chat.
  const gone = kept.length < MOST_KEPT ? undefined : kept.find(s => !s.pinned);
  tab.sentPrompts = [...kept.filter(s => s !== gone), sent].sort((a, b) => a.at - b.at);
  persist();
  emit(EVENTS.workspaces);
  emit(EVENTS.sentPrompts, tab);
}

/** A new agent is there: its line says how it stands. @param {Tab} tab the chat it was started from @param {Tab} next */
export function hasStarted(tab, next) {
  starting.delete(next.id);
  persist();
  emit(EVENTS.sentPrompts, tab);
}

/** How often a new agent that asks something first is looked at again. */
const ASKS_AGAIN_MS = 1000;

/**
 * Waits until a new agent can take its prompt: it's ready, and what it asked first is answered.
 * @param {Tab} next
 * @param {number} until
 * @param {() => boolean} [wanted] whether it's still waited for
 * @returns {Promise<boolean>}
 */
export async function readyForPrompt(next, until, wanted = () => true) {
  while (await terminalReady(next, until, wanted) && wanted()) {
    if (!state.tabs.has(next.id) || !runningAgent(next)) return false;
    if (next.agent?.state !== AGENT_STATE.needsInput) return true;
    if (Date.now() >= until) return false;
    await new Promise(resolve => setTimeout(resolve, ASKS_AGAIN_MS));
  }
  return false;
}

/**
 * Types the prompt into the new agent once it's ready; one it didn't get is copied, with a note.
 * @param {Tab} tab
 * @param {Tab} next
 * @param {string} prompt
 * @param {(tab: Tab, prompt: string) => Promise<boolean>} type whether it went
 * @param {string} copied
 */
async function deliver(tab, next, prompt, type, copied) {
  const ready = await readyForPrompt(next, Date.now() + START_WAIT_MS);
  const from = next.startedFrom;
  let went = false;
  if (ready && from) {
    // Its own chat starts here: what was said before is the conversation it was given.
    from.at = Date.now();
    // One that knows the conversation has its guides from there.
    const guided = from.knows === KNOWS.prompt && typesGuides(next);
    went = await type(next, guided ? typedWithGuides(prompt, await firstGuides(next)) : prompt);
  }
  if (!went) {
    const sent = tab.sentPrompts?.find(s => s.id === next.id);
    if (sent) sent.failed = true;
    keepPrompt(copied, NOT_THERE, next.view?.el.ownerDocument);
  }
  hasStarted(tab, next);
}

// ---- What becomes of them ----

/**
 * The chat a terminal was started from, and its prompt there; null for one that wasn't, or whose chat was closed. One
 * reopened from its line (or Recently closed) is found by its conversation.
 * @param {Tab} tab
 * @returns {{ parent: Tab, sent: SentPrompt } | null}
 */
function sentTo(tab) {
  const parent = tab.startedFrom && state.tabs.get(tab.startedFrom.parent);
  const sent = parent ? parent.sentPrompts?.find(s => s.id === tab.id) : null;
  if (parent && sent) return { parent, sent };
  const session = agentSessionOf(tab)?.agentSession;
  // Looked for once per conversation: agents at work report several times a second.
  if (!session || tab.startedFrom || looked.get(tab) === session) return null;
  looked.set(tab, session);
  for (const chat of state.tabs.values()) {
    if (chat === tab) continue;
    const kept = chat.sentPrompts?.find(s => s.session === session && !state.tabs.has(s.id));
    if (kept) return adopt(chat, kept, tab);
  }
  return null;
}

/**
 * A closed agent's conversation is back, in another terminal: its line leads there again.
 * @param {Tab} parent
 * @param {SentPrompt} sent
 * @param {Tab} tab
 */
function adopt(parent, sent, tab) {
  sent.id = tab.id;
  tab.startedFrom = { parent: parent.id, name: tabTitle(parent), branch: sent.base ?? '', at: sent.at, knows: sent.knows ?? KNOWS.prompt, ...(sent.how ? { how: sent.how } : {}) };
  emit(EVENTS.workspaces);
  return { parent, sent };
}

/**
 * Keeps in the chat what its line needs once the new agent's terminal is closed, and draws the line again.
 * @param {Tab} tab the new agent's terminal
 */
function follow(tab) {
  const found = sentTo(tab);
  if (!found) return;
  const { parent, sent } = found;
  const merged = tab.worktree?.merged;
  const undone = !merged && !!tab.worktree && seenMerged.has(tab);
  if (merged) seenMerged.add(tab); else seenMerged.delete(tab);
  const now = {
    name: tabTitle(tab), branch: tab.worktree?.branch ?? sent.branch, base: tab.startedFrom?.branch, knows: tab.startedFrom?.knows,
    session: agentSessionOf(tab)?.agentSession ?? sent.session, folder: tab.worktree?.path ?? sent.folder,
    ...(merged && merged.commit !== sent.merged?.commit ? { merged: { commit: merged.commit, base: merged.base, commits: merged.commits }, told: false } : {}),
    ...(undone ? { merged: undefined, told: undefined } : {}),
  };
  if (Object.entries(now).some(([key, value]) => /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (sent))[key] !== value)) {
    Object.assign(sent, now);
    persist();
  }
  const shows = JSON.stringify([now.name, now.branch, sent.merged, tab.agent?.state, runningAgent(tab), state.tabs.has(tab.id)]);
  if (shown.get(sent) === shows) return;
  shown.set(sent, shows);
  emit(EVENTS.sentPrompts, parent);
}

/**
 * A new agent's screen changed: while it asks, or starts and may ask, the chat that sent its prompt shows the question.
 * @param {Tab} tab
 */
export function sentScreen(tab) {
  if (tab.agent?.state !== AGENT_STATE.needsInput && !starting.has(tab.id)) return;
  const parent = state.tabs.get(tab.startedFrom?.parent ?? '');
  if (parent) emit(EVENTS.sentPrompts, parent);
}

on(EVENTS.agent, follow);
on(EVENTS.tab, tab => { if (tab?.startedFrom) follow(tab); });
on(EVENTS.tabClosed, tab => { if (tab) follow(tab); });

/** A merge the agent here is to hear of. @typedef {{ sent: SentPrompt, branch: string, base: string, commits: number, commit: string }} ToTell */

/**
 * The merges of this chat's new agents that its own agent hasn't been told of.
 * @param {Tab} tab
 * @returns {ToTell[]}
 */
export const mergesToTell = tab => (tab.sentPrompts ?? []).flatMap(sent =>
  (sent.merged && !sent.told ? [{ sent, branch: sent.branch, base: sent.merged.base, commits: sent.merged.commits, commit: sent.merged.commit }] : []));

/** A prompt that told of them went. @param {ToTell[]} merges */
export function toldMerges(merges) {
  // Not one merged again meanwhile: that merge wasn't in the prompt.
  for (const { sent, commit } of merges) if (sent.merged?.commit === commit) sent.told = true;
  if (merges.length) persist();
}
