// @ts-check
// Hands a chat's work to another agent (rules and words: js/handoverrules.js; the picker is js/chatpicker.js, the balloon
// js/handoverballoon.js): once the turn is over the agent here writes a summary out of sight, the other one starts in the
// same folder (or a new worktree, when the box says so), and is given the summary, the newest prompts word for word and
// what the user typed. The chat here stays open, and the new agent reads the rest with its read_handover tool.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, on, emit, runningAgent, isRemote, tabTitle, EVENTS } from './store.js';
import { closeTab } from './panes.js';
import { addApiMethods } from './api.js';
import { agentKind } from './agentkinds.js';
import { modelWords } from './agentmodelwords.js';
import { commandLine } from './quoting.js';
import { PROFILE_ICON } from './constants.js';
import { localProfile } from './teamterminals.js';
import { isRemoteAgent } from './planchoice.js';
import { isAgentWorking } from './agentline.js';
import { typeFirstLong } from './longprompt.js';
import { tabFolder, repoOf } from './gitstatus.js';
import { goesAway, takesAlong, wentAway } from './nextprompt.js';
import { KNOWS, fromBranch } from './nextpromptrules.js';
import { worktreeBeside, openStarted, noteSent, hasStarted, readyForPrompt } from './sentprompts.js';
import { START_WAIT_MS } from './worktreemake.js';
import { SETUP_END } from './worktreesetup.js';
import { firstGuides, typesGuides } from './guides.js';
import { typedWithGuides } from './guiderules.js';
import { takeChatText, putBackChatText } from './chattext.js';
import { alongOf } from './chatalong.js';
import { talkOf, writeSummary } from './chatsummary.js';
import { HOW, STEP, HANDED_ENV, HANDOVER_METHOD, HANDOVER_TASK, RECENT_PROMPTS, briefText, handedTo, didntStart } from './handoverrules.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {import('./chatsummary.js').Talk} Talk */
/** @typedef {import('./sentprompts.js').Beside} Beside */

/**
 * A hand-over under way: to whom, what the user typed for it, how far it is, why it stopped (null while it goes on), the
 * new terminal, what stops the summary, and whether it was called off.
 * @typedef {{ pick: AgentPick, here: string, text: string, step: string, problem: string | null, next: Tab | null,
 *   stop: (() => void) | null, off: boolean }} HandOver
 */

/** @type {Map<Tab, HandOver>} */
const under = new Map();
/** Hand-overs that wait for a turn to end look again at each of these. @type {Set<() => void>} */
const waiting = new Set();

/** The hand-over under way in a chat; null for none. @param {Tab} tab */
export const handOverOf = tab => under.get(tab) ?? null;
/** Whether one goes on there, not one that failed. @param {Tab} tab */
export const isHandingOver = tab => under.get(tab)?.problem === null;

/**
 * Whether a chat's work can go to another agent, or its conversation to a new chat: an agent on this computer the user
 * works with, not one that works for a team or another agent.
 * @param {Tab} tab
 */
export const isOwnChat = tab => !!runningAgent(tab) && !tab.exited && !tab.virtual && !tab.team && !tab.worker && !isRemote(tab) && !isRemoteAgent(tab);

/**
 * Starts handing over; the box's text goes along.
 * @param {Tab} tab
 * @param {AgentPick} pick
 */
export function handOver(tab, pick) {
  const here = runningAgent(tab);
  if (!here || isHandingOver(tab)) return;
  // One that failed gives its text back first: it goes along with this one.
  callOff(tab);
  void begin(tab, { pick, here, text: takeChatText(tab), step: STEP.writing, problem: null, next: null, stop: null, off: false });
}

/** Tries one that failed again, from the start: the chat may have gone on. @param {Tab} tab */
export function handOverAgain(tab) {
  const failed = under.get(tab);
  if (failed?.problem) void begin(tab, { ...failed, step: STEP.writing, problem: null, next: null, stop: null });
}

/**
 * Calls a hand-over off, at any step, or clears one that failed: what was started of the new agent goes, and the text is
 * back in the box.
 * @param {Tab} tab
 */
export function callOff(tab) {
  const h = under.get(tab);
  if (!h) return;
  h.off = true;
  under.delete(tab);
  h.stop?.();
  closeStarted(h);
  lookAgain();
  if (state.tabs.has(tab.id)) putBackChatText(tab, h.text);
  emit(EVENTS.handOver, tab);
}

/** @param {HandOver} h */
function closeStarted(h) {
  const { next } = h;
  h.next = null;
  if (!next || !state.tabs.has(next.id)) return;
  // Nothing was done in it: no entry in the closed terminals' history.
  next.noHistory = true;
  closeTab(next);
}

/** @param {Tab} tab @param {HandOver} h @param {string} step */
function reach(tab, h, step) {
  h.step = step;
  emit(EVENTS.handOver, tab);
}

/**
 * It stops here, and the balloon says why; one called off meanwhile has nothing to say.
 * @param {Tab} tab
 * @param {HandOver} h
 * @param {string} problem
 * @returns {null}
 */
function fail(tab, h, problem) {
  if (h.off) return null;
  h.problem = problem;
  closeStarted(h);
  emit(EVENTS.handOver, tab);
  return null;
}

/**
 * The steps, one after the other; each looks first whether it was called off meanwhile.
 * @param {Tab} tab
 * @param {HandOver} h
 */
async function begin(tab, h) {
  under.set(tab, h);
  const before = talkOf(tab);
  if (isAgentWorking(tab)) {
    reach(tab, h, STEP.waits);
    await turnEnded(tab, h);
  }
  if (h.off) return;
  const talk = talkOf(tab) ?? before;
  const said = talk ? await saidIn(tab, h, talk) : null;
  if (h.off || (talk && !said)) return;
  reach(tab, h, STEP.starting);
  const next = await startNext(tab, h, talk && said ? { ...talk, turns: said.total } : null);
  if (!next) return;
  if (!await readyForPrompt(next, Date.now() + START_WAIT_MS)) return fail(tab, h, didntStart(agentKind(h.pick.agent).short));
  if (h.off) return;
  reach(tab, h, STEP.giving);
  if (!await give(tab, h, next, said)) return fail(tab, h, didntStart(agentKind(h.pick.agent).short));
  finish(tab, h, next);
}

/** @param {Tab} tab @param {HandOver} h @returns {Promise<void>} */
async function turnEnded(tab, h) {
  while (!h.off && isAgentWorking(tab)) await new Promise(resolve => { waiting.add(() => resolve(undefined)); });
}

/** Those waiting for a turn to end look at it again. */
function lookAgain() {
  const all = [...waiting];
  waiting.clear();
  for (const look of all) look();
}
on(EVENTS.agent, lookAgain);

/** What the new agent is told was said. @typedef {{ summary: string, turns: import('./handoverrules.js').Turn[], total: number }} Said */

/**
 * The summary, and the newest turns word for word; null when it couldn't be had (the balloon says why).
 * @param {Tab} tab
 * @param {HandOver} h
 * @param {Talk} talk
 * @returns {Promise<Said | null>}
 */
async function saidIn(tab, h, talk) {
  reach(tab, h, STEP.writing);
  let summary;
  try {
    summary = await writeSummary(talk, HANDOVER_TASK, stop => { h.stop = stop; });
  } catch (e) {
    fail(tab, h, /** @type {Error} */ (e).message);
    return null;
  } finally {
    h.stop = null;
  }
  const recent = await request(PAGE.handoverRecent, { ...talk, prompts: RECENT_PROMPTS });
  if (recent.problem) {
    fail(tab, h, recent.problem);
    return null;
  }
  return { summary, turns: recent.turns, total: recent.total };
}

/**
 * What the new chat is called: as this one, with the new agent in place of the one a hand-over to here added.
 * @param {Tab} tab
 * @param {string} here
 * @param {string} to
 */
function nextName(tab, here, to) {
  const name = tabTitle(tab);
  const added = ` (${here})`;
  return `${name.endsWith(added) ? name.slice(0, -added.length) : name} (${to})`;
}

/**
 * Opens the new agent's terminal; the user stays in the chat. Null when it couldn't, or was called off meanwhile.
 * @param {Tab} tab
 * @param {HandOver} h
 * @param {NonNullable<NonNullable<Tab['startedFrom']>['talk']> | null} talk what read_handover reads there
 * @returns {Promise<Tab | null>}
 */
async function startNext(tab, h, talk) {
  const agent = agentKind(h.pick.agent);
  const profile = localProfile();
  if (!profile) return fail(tab, h, didntStart(agent.short));
  const away = goesAway(tab, true);
  const { place, problem } = away ? await worktreeBeside(tab, h.text || tabTitle(tab), takesAlong(tab).copyFiles, h.text) : { place: null, problem: null };
  if (away && !place) return fail(tab, h, problem ?? didntStart(agent.short));
  if (h.off || place?.end === SETUP_END.closed) {
    // Made for an agent that never started there; one whose set-up the closed chat left is kept, as for a prompt.
    if (place && place.end !== SETUP_END.closed) void request(PAGE.worktreeRemove, { repo: place.made.repo, path: place.made.path, branch: place.made.branch, deleteBranch: true, force: true });
    return null;
  }
  const folder = tabFolder(tab);
  const next = openStarted(tab, {
    profile: profile.id, cwd: place?.made.path ?? folder, place, goes: false, name: nextName(tab, agentKind(h.here).short, agent.short),
    command: commandLine([agent.program, ...modelWords(h.pick.agent, h.pick)], profile.shellIcon ?? profile.icon ?? PROFILE_ICON.powerShell),
    env: talk ? { [HANDED_ENV]: '1' } : null,
  }, { branch: fromBranch(place ? place.base : repoOf(folder)?.branch), knows: KNOWS.prompt, how: HOW.hand, ...(talk ? { talk } : {}) });
  h.next = next;
  return next;
}

/**
 * Gives the new agent what it needs. With no conversation yet there's only what was typed, or nothing.
 * @param {Tab} tab
 * @param {HandOver} h
 * @param {Tab} next
 * @param {Said | null} said
 * @returns {Promise<boolean>} whether it went
 */
async function give(tab, h, next, said) {
  const brief = said
    ? briefText({ agent: agentKind(h.here).short, summary: said.summary, turns: said.turns, files: (tab.changes ?? []).map(file => file.path), along: alongOf(tab), text: h.text })
    : h.text;
  if (!brief) return true;
  const given = typesGuides(next) ? typedWithGuides(brief, await firstGuides(next)) : brief;
  return typeFirstLong(next, given, () => !h.off);
}

/** @param {Tab} tab @param {HandOver} h @param {Tab} next */
function finish(tab, h, next) {
  // Called off as the last key went in: it closed already.
  if (h.off) return;
  under.delete(tab);
  if (next.worktree) wentAway(tab);
  noteSent(tab, next, { prompt: handedTo(agentKind(h.pick.agent).short), agent: h.pick.agent, how: HOW.hand, branch: repoOf(tabFolder(tab))?.branch ?? '' });
  hasStarted(tab, next);
  emit(EVENTS.handOver, tab);
}

// The chat was closed: nothing goes on for it.
on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => { if (under.has(tab)) callOff(tab); });

/**
 * read_handover: a part of the conversation an agent took over, as far as it went then.
 * @param {{ part?: unknown, from?: string | null }} args
 */
async function readHandOver({ part, from }) {
  const talk = from ? state.tabs.get(from)?.startedFrom?.talk : null;
  if (!talk) throw new Error('read_handover is for an agent that took over a conversation, and none was handed to this terminal.');
  const wanted = Math.max(1, Math.trunc(Number(part)) || 1);
  const reply = await request(PAGE.handoverPart, { ...talk, part: wanted });
  if (reply.problem) throw new Error(reply.problem);
  if (!reply.text) throw new Error(`There’s no part ${wanted}: it has ${reply.parts}.`);
  return { part: wanted, parts: reply.parts, text: reply.text };
}
addApiMethods({ [HANDOVER_METHOD]: readHandOver });
