// @ts-check
// Hands a chat's work to another agent, in the same chat (rules and words: js/handoverrules.js; the picker is
// js/chatpicker.js, the balloon js/handoverballoon.js): once the turn is over the agent here writes a summary out of sight
// and ends, the other one starts in its terminal (js/agentswitch.js), and is given the summary, the newest prompts word for
// word and what the user typed. What was said before stays over it (js/chatearlier.js), and the new agent reads the rest
// with its read_handover tool. When the other one can't take over, the first comes back in its conversation.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, on, emit, persist, runningAgent, activityChanged, isRemote, EVENTS } from './store.js';
import { addApiMethods } from './api.js';
import { agentKind, SESSION_ID } from './agentkinds.js';
import { isRemoteAgent } from './planchoice.js';
import { isAgentWorking } from './agentline.js';
import { typeFirstLong } from './longprompt.js';
import { AGENT_STATE } from './constants.js';
import { KNOWS } from './nextpromptrules.js';
import { readyForPrompt } from './sentprompts.js';
import { START_WAIT_MS } from './worktreemake.js';
import { firstGuides, typesGuides } from './guides.js';
import { typedWithGuides } from './guiderules.js';
import { takeChatText, putBackChatText } from './chattext.js';
import { alongOf } from './chatalong.js';
import { talkOf, writeSummary } from './chatsummary.js';
import { chatLines, startQuestion, isCompact, hasAnswer } from './compact.js';
import { keepEarlier, passEarlierOn, noteHandedSession } from './chatearlier.js';
import { endAgent } from './agentexit.js';
import { startOther, bringAgentBack } from './agentswitch.js';
import { STEP, HANDED_ENV, HANDOVER_METHOD, HANDOVER_TASK, RECENT_PROMPTS, stepsFor, briefText, didntStart, didntClose } from './handoverrules.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {import('./chatsummary.js').Talk} Talk */
/** @typedef {import('./handoverrules.js').Along} Along */

/**
 * A hand-over under way: from whom and to whom, what the user typed for it, its steps, how far it is, why it stopped (null while it
 * goes on), what stops the summary, whether it was called off, and whether the agent here has made place already, with
 * what the chat had handed over before.
 * @typedef {{ pick: AgentPick, here: string, text: string, steps: string[], step: string, problem: string | null, stop: (() => void) | null,
 *   off: boolean, left: boolean, before: Tab['handed'], beforeEnv: Tab['env'] }} HandOver
 */

/** How long the new agent gets to say its first turn began: one whose hooks the user hasn't trusted never does. */
const REPORTS_MS = 30_000;

/** @type {Map<Tab, HandOver>} */
const under = new Map();
// Status can disappear or return without a new agent report.
on(EVENTS.handOver, tab => activityChanged(tab, true));
/** Hand-overs that wait for a turn to end, or for a first answer, look again at each of these. @type {Set<() => void>} */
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
  const text = takeChatText(tab);
  void begin(tab, { pick, here, text, ...firstStep(tab, text), problem: null, stop: null, off: false, left: false, before: tab.handed, beforeEnv: tab.env });
}

/** Its steps, and the first of them. @param {Tab} tab @param {string} text */
function firstStep(tab, text) {
  const steps = stepsFor({ talk: !!talkOf(tab), text: !!text });
  return { steps, step: steps[0] };
}

/** Tries one that failed again, from the start: the chat may have gone on. @param {Tab} tab */
export function handOverAgain(tab) {
  const failed = under.get(tab);
  if (!failed?.problem || !isOwnChat(tab)) return;
  // To the agent that is there now: only the user knows whom they want then.
  if (runningAgent(tab) === failed.pick.agent) return callOff(tab);
  void begin(tab, { ...failed, here: runningAgent(tab) ?? failed.here, ...firstStep(tab, failed.text), problem: null, stop: null, left: false, before: tab.handed, beforeEnv: tab.env });
}

/**
 * Calls a hand-over off, until the new agent has the work, or clears one that failed: the agent that was here goes on, and the text is back in
 * the box.
 * @param {Tab} tab
 */
export function callOff(tab) {
  const h = under.get(tab);
  if (!h || h.off || tab.takingOver) return;
  h.off = true;
  h.stop?.();
  // The agent here made place already: it comes back first (begin).
  if (h.left && h.problem === null) reach(tab, h, STEP.back);
  else release(tab, h);
  lookAgain();
}

/** It's over: the chat is its agent's again, and what didn't go is back in the box. @param {Tab} tab @param {HandOver} h */
function release(tab, h) {
  if (under.get(tab) !== h) return;
  under.delete(tab);
  tab.handing = null;
  if (state.tabs.has(tab.id)) putBackChatText(tab, h.text);
  emit(EVENTS.handOver, tab);
}

/** @param {Tab} tab @param {HandOver} h @param {string} step */
function reach(tab, h, step) {
  h.step = step;
  emit(EVENTS.handOver, tab);
}

/**
 * Hands over, or has the first agent back when that stops midway; then the balloon says why.
 * @param {Tab} tab
 * @param {HandOver} h
 */
async function begin(tab, h) {
  under.set(tab, h);
  const problem = await pass(tab, h);
  const stopped = h.off || problem !== null;
  if (stopped && h.left && state.tabs.has(tab.id)) await goBack(tab, h);
  if (under.get(tab) !== h) return;
  if (h.off) return release(tab, h);
  if (!stopped && tab.handing?.talk) tab.handoverRecovery = tab.handing;
  tab.handing = null;
  if (stopped) h.problem = problem;
  else {
    updateRecovery(tab);
    if (h.step === STEP.giving) await firstAnswer(tab, h);
    under.delete(tab);
  }
  persist();
  emit(EVENTS.handOver, tab);
}

/**
 * The work is the new agent's now; the balloon stays until that one says or does something, or its turn is over.
 * @param {Tab} tab
 * @param {HandOver} h
 */
async function firstAnswer(tab, h) {
  tab.takingOver = true;
  persist();
  reach(tab, h, STEP.working);
  const until = Date.now() + REPORTS_MS;
  const reports = setTimeout(lookAgain, REPORTS_MS);
  /** Its turn goes on, or it hasn't said yet that it began. */
  const works = () => tab.agent?.state === AGENT_STATE.working || (!tab.agent?.hadTurn && tab.agent?.state !== AGENT_STATE.needsInput && Date.now() < until);
  // In the Native view its own screen says how far it is.
  while (state.tabs.has(tab.id) && runningAgent(tab) && works() && isCompact(tab) && !hasAnswer(tab)) await look();
  clearTimeout(reports);
  tab.takingOver = false;
}

/**
 * The steps, one after the other; each looks first whether it was called off meanwhile.
 * @param {Tab} tab
 * @param {HandOver} h
 * @returns {Promise<string | null>} why it stopped; null when it went, or was called off
 */
async function pass(tab, h) {
  const { said, talk, problem } = await sumUp(tab, h);
  if (h.off || problem) return problem;
  // As they are now: the new agent has none of these.
  const along = alongOf(tab);
  reach(tab, h, STEP.starting);
  const agent = agentKind(h.pick.agent).short;
  const wanted = () => !h.off;
  if (talk && said) keepEarlier(tab, { ...talk, turns: said.total, ...sinceOf(tab, talk) }, chatLines(tab, talk.session));
  else passEarlierOn(tab);
  h.left = true;
  if (!await endAgent(tab)) return didntClose(agentKind(h.here).short);
  if (h.off) return null;
  if (!await startOther(tab, h.pick, talk ? HANDED_ENV : null, wanted) || !await readyForPrompt(tab, Date.now() + START_WAIT_MS, wanted)) return didntStart(agent);
  if (h.off) return null;
  if (tab.handing) tab.handing.giving = true;
  if (h.steps.includes(STEP.giving)) reach(tab, h, STEP.giving);
  return await give(tab, h, said, along) ? null : didntStart(agent);
}

/**
 * Where a copy's own part of its conversation starts: what came before is another chat's.
 * @param {Tab} tab
 * @param {Talk} talk
 */
function sinceOf(tab, { session }) {
  const from = tab.startedFrom;
  return from?.knows === KNOWS.conversation && (!from.session || from.session === session) ? { since: from.at } : {};
}

/**
 * The first agent again, in its conversation. Where the new one can't be ended, that one keeps the terminal.
 * @param {Tab} tab
 * @param {HandOver} h
 */
async function goBack(tab, h) {
  if (tab.handing) tab.handing.giving = false;
  reach(tab, h, STEP.back);
  const talk = tab.handing?.talk ?? null;
  // Else it never left. One that doesn't come back now does so after a restart.
  if (runningAgent(tab) !== h.here) {
    if (!await endAgent(tab, { atPrompt: false })) return;
    await bringAgentBack(tab, h.here, talk);
  }
  tab.handed = h.before;
  tab.env = h.beforeEnv;
  persist();
}

/** What the new agent is told was said. @typedef {{ summary: string, turns: import('./handoverrules.js').Turn[], total: number }} Said */

/**
 * Waits for the turn to end, and has the agent sum up; again when a turn began meanwhile (a line Termilly typed).
 * @param {Tab} tab
 * @param {HandOver} h
 * @returns {Promise<{ said: Said | null, talk: Talk | null, problem: string | null }>} no talk: there's no conversation yet
 */
async function sumUp(tab, h) {
  for (;;) {
    if (isAgentWorking(tab)) {
      reach(tab, h, STEP.waits);
      await turnEnded(tab, h);
    }
    const talk = talkOf(tab);
    if (h.off || !runningAgent(tab)) return { said: null, talk, problem: h.off ? null : didntStart(agentKind(h.pick.agent).short) };
    tab.handing = { here: h.here, to: h.pick.agent, talk, handed: h.before, env: h.beforeEnv };
    // The turn it waited for may have been the chat's first.
    h.steps = stepsFor({ talk: !!talk, text: !!h.text });
    reach(tab, h, h.steps[0]);
    const { said, problem } = talk ? await saidIn(h, talk) : { said: null, problem: null };
    if (h.off || problem || !isAgentWorking(tab)) return { said, talk, problem: h.off ? null : problem };
    tab.handing = null;
  }
}

/** @param {Tab} tab @param {HandOver} h @returns {Promise<void>} */
async function turnEnded(tab, h) {
  while (!h.off && isAgentWorking(tab)) await look();
}

/** Until there may be something new to see. @returns {Promise<void>} */
const look = () => new Promise(resolve => { waiting.add(resolve); });

/** Those waiting for a turn to end, or for a first answer, look again. */
function lookAgain() {
  const all = [...waiting];
  waiting.clear();
  for (const look of all) look();
}
on(EVENTS.agent, lookAgain);
on(EVENTS.chatDrawn, (/** @type {Tab | undefined} */ tab) => { if (tab?.takingOver) lookAgain(); });
// Codex says its session with its first prompt, which may be after the work went.
on(EVENTS.agent, tab => { if (tab?.handed && !tab.handing) updateRecovery(tab); });

/** A startup hook can name a fresh session before there's anything to resume. @param {Tab} tab */
function updateRecovery(tab) {
  const pending = tab.handoverRecovery;
  if (pending) {
    if (runningAgent(tab) === pending.to && (!tab.agent?.hadTurn || !tab.agent.session || !SESSION_ID.test(tab.agent.session))) return;
    tab.handoverRecovery = null;
    persist();
  }
  noteHandedSession(tab);
}

/**
 * The summary, and the newest turns word for word, or why they couldn't be had.
 * @param {HandOver} h
 * @param {Talk} talk
 * @returns {Promise<{ said: Said | null, problem: string | null }>}
 */
async function saidIn(h, talk) {
  let summary;
  try {
    summary = await writeSummary(talk, HANDOVER_TASK, stop => { h.stop = stop; });
  } catch (e) {
    return { said: null, problem: /** @type {Error} */ (e).message };
  } finally {
    h.stop = null;
  }
  const recent = await request(PAGE.handoverRecent, { ...talk, prompts: RECENT_PROMPTS });
  return recent.problem ? { said: null, problem: recent.problem } : { said: { summary, turns: recent.turns, total: recent.total }, problem: null };
}

/**
 * Gives the new agent what it needs. With no conversation yet there's only what was typed, or nothing.
 * @param {Tab} tab
 * @param {HandOver} h
 * @param {Said | null} said
 * @param {Along} along
 * @returns {Promise<boolean>} whether it went
 */
async function give(tab, h, said, along) {
  const brief = said
    ? briefText({ agent: agentKind(h.here).short, summary: said.summary, turns: said.turns, files: (tab.changes ?? []).map(file => file.path), along, text: h.text })
    : h.text;
  if (!brief) return true;
  const given = typesGuides(tab) ? typedWithGuides(brief, await firstGuides(tab)) : brief;
  return typeFirstLong(tab, given, () => !h.off, () => !!startQuestion(tab));
}

// The chat was closed: nothing goes on for it.
on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => {
  if (tab.takingOver) lookAgain();
  else if (under.has(tab)) callOff(tab);
});

/** The conversation a terminal's agent took over last; or, in one an older Termilly opened for it, the first chat's. @param {string | null | undefined} id */
function talkGiven(id) {
  const tab = id ? state.tabs.get(id) : null;
  if (!tab?.handed) return tab?.startedFrom?.talk ?? null;
  // Not once its chat was cleared.
  const { session, talks } = tab.handed;
  return !session || session === tab.agent?.session ? talks.at(-1) ?? null : null;
}

/**
 * read_handover: a part of the conversation an agent took over, as far as it went then.
 * @param {{ part?: unknown, from?: string | null }} args
 */
async function readHandOver({ part, from }) {
  const talk = talkGiven(from);
  if (!talk) throw new Error('read_handover is for an agent that took over a conversation, and none was handed to this terminal.');
  const { agent, session, folder, turns } = talk;
  const wanted = Math.max(1, Math.trunc(Number(part)) || 1);
  const reply = await request(PAGE.handoverPart, { agent, session, folder, turns, part: wanted });
  if (reply.problem) throw new Error(reply.problem);
  if (!reply.text) throw new Error(`There’s no part ${wanted}: it has ${reply.parts}.`);
  return { part: wanted, parts: reply.parts, text: reply.text };
}
addApiMethods({ [HANDOVER_METHOD]: readHandOver });
