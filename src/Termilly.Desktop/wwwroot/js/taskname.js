// @ts-check
// Agent terminals named by their task. While the user gives a terminal no name of its own, its agent's session is called
// after its topic, in place of "Claude Code" or "Codex" (store.js tabTitle): the first prompt's first words at once,
// then after every prompt the name in a few words its agent gives the session's topic ("Release notes for 1.11.0",
// Features/TaskNames.cs). Only the user's own last prompts and the name so far are sent, never the agent's replies: a
// name from the whole conversation said less about what was asked. A new session (/clear) starts its own name.

import { state, emit, on, persist, runningAgent, showsAgentName, EVENTS } from './store.js';
import { send, onHost } from './host.js';
import { PAGE, HOST } from './protocol.js';
import { HOOK_EVENT } from './constants.js';
import { ICONS } from './ui.js';
import { agentKind } from './agentkinds.js';
import { isBrief } from './handoverrules.js';

/** The first words a name starts as, until the agent's name comes. */
const FIRST_WORDS = 3;
/** The words the agent's name may have. */
const MAX_WORDS = 5;
/** Longer, a name crowds the sidebar's row: words are dropped from its end, and one long word is cut. */
const MAX_LENGTH = 40;
/** The sessions whose names a terminal keeps, so one resumed is called as before (as many as myprompts.js keeps). */
const KEPT_NAMES = 20;
/**
 * A session's last prompts sent for its name, and how much of each: enough to tell its topic. They're kept in memory
 * only, never saved, so they outlive neither a restart nor the terminal; a terminal that keeps no history keeps only the
 * latest.
 */
const KEPT_PROMPTS = 6;
const PROMPT_CHARS = 400;

/** Words a prompt often starts with that say nothing of its task, skipped when its first words name it. */
const FILLER = new Set(['please', 'pls', 'hey', 'hi', 'ok', 'okay', 'so', 'now', 'can', 'could', 'would', 'will', 'you',
  'lets', "let's", 'i', "i'd", 'we', 'want', 'need', 'like', 'to', 'help', 'me']);

/** Signs around a word, which aren't part of a name. */
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/**
 * Up to five words of a text (or `most`), without the signs around them, at most MAX_LENGTH characters; null when
 * nothing is left.
 * @param {string} text
 * @param {number} [most]
 */
export function shortName(text, most = MAX_WORDS) {
  const words = text.split(/\s+/).map(w => w.replace(EDGES, '')).filter(Boolean).slice(0, most);
  while (words.length > 1 && words.join(' ').length > MAX_LENGTH) words.pop();
  return words.join(' ').slice(0, MAX_LENGTH) || null;
}

/** A prompt's words from the first that says something of its task; none when none does. @param {string[]} words */
export function pastFiller(words) {
  const start = words.findIndex(w => !FILLER.has(w.toLowerCase().replaceAll('’', "'").replace(EDGES, '')));
  return start < 0 ? [] : words.slice(start);
}

/**
 * A prompt's first words that say something, as a name ("Fix the login" from "please fix the login page"), or null.
 * @param {string} prompt
 */
export function firstWords(prompt) {
  const words = pastFiller((prompt.trim().split(/\r?\n/)[0] ?? '').split(/\s+/));
  const name = shortName(words.join(' '), FIRST_WORDS);
  return name && name[0].toUpperCase() + name.slice(1);
}

/**
 * Whether the terminal is named by its task now: the setting and its own switch are on, the user gave it no name, and it
 * shows its agent's name (a server's terminal is called after the server). A team member's terminal is named by its run.
 * @param {Tab} tab
 */
const namedByTask = tab => !!state.settings.agents.nameByTask && !tab.taskNameOff && !tab.name && !tab.virtual && !tab.team
  && showsAgentName(tab);

/** The session its agent runs now: main.js keeps the last one in tab.agent when a report doesn't say. @param {Tab} tab */
const sessionOf = tab => tab.agent?.session ?? null;

/** @param {Tab} tab @param {string | null} session */
const taskOf = (tab, session) => tab.taskNames?.find(t => t.session === session);

/** Prompts by terminal and session (key()), oldest first. @type {Map<string, string[]>} */
const promptsKept = new Map();
/**
 * The last question sent by terminal and session: an answer to any other is late, a newer prompt having been sent (or
 * none asked for it). Numbered across the page, so a session named again later never takes an old answer for its own.
 * @type {Map<string, number>}
 */
const lastAsked = new Map();
let asks = 0;
/** Who waits for the agent's name for a session's last prompt (agentTaskName), by key(). @type {Map<string, ((name: string | null) => void)[]>} */
const waiting = new Map();

/** Ends the waits for a session's name. @param {string} at key() @param {string | null} name */
function endWaits(at, name) {
  for (const done of waiting.get(at) ?? []) done(name);
  waiting.delete(at);
}

/** @param {Tab} tab @param {string | null} session */
const key = (tab, session) => `${tab.id}\n${session ?? ''}`;

// A closed terminal's prompts go with it.
on(EVENTS.tabClosed, (/** @type {Tab | undefined} */ tab) => {
  if (!tab) return;
  for (const at of [...waiting.keys()]) if (at.startsWith(`${tab.id}\n`)) endWaits(at, null);
  for (const map of [promptsKept, lastAsked]) for (const at of map.keys()) if (at.startsWith(`${tab.id}\n`)) map.delete(at);
});

/** @param {Tab} tab @param {TaskName} task the session's name, new or changed */
function setTaskName(tab, task) {
  tab.taskNames = [...(tab.taskNames ?? []).filter(t => t.session !== task.session), task].slice(-KEPT_NAMES);
  emit(EVENTS.tab, tab);
  persist();
}

/**
 * An agent's report (main.js): a session's first prompt names it by its first words, and while the terminal is named by
 * its task its agent is asked after every prompt for a name for the session's topic (the host asks only Claude Code and
 * Codex). Prompts are kept even while the terminal has a name of its own, so the topic is known once that is cleared. An
 * agent in WSL or on another computer runs under another sign-in, so this computer's isn't asked: it keeps the first words.
 * @param {Tab} tab
 * @param {{ event?: string, prompt?: string | null }} m
 */
export function taskNameReport(tab, m) {
  if (m.event !== HOOK_EVENT.userPromptSubmit || !m.prompt || !state.settings.agents.nameByTask || tab.virtual || tab.team) return;
  const session = sessionOf(tab);
  const agent = runningAgent(tab);
  const was = taskOf(tab, session);
  // Its work was handed over: the same task, so the same name.
  if (isBrief(m.prompt)) {
    const before = tab.taskNames?.at(-1)?.name;
    if (!was && before) setTaskName(tab, { session, name: before });
    return;
  }
  const name = was?.name ?? firstWords(m.prompt) ?? agentName(agent);
  if (!was) setTaskName(tab, { session, name });
  const at = key(tab, session);
  const prompts = [...(tab.noHistory ? [] : promptsKept.get(at) ?? []), m.prompt.slice(0, PROMPT_CHARS)].slice(-KEPT_PROMPTS);
  promptsKept.set(at, prompts);
  lastAsked.delete(at);
  if (!agent || tab.agent?.remote || !namedByTask(tab)) return;
  lastAsked.set(at, ++asks);
  send(PAGE.tasknameAsk, { id: tab.id, session, agent, name: name === agentName(agent) ? null : name, prompts, request: asks });
}

/**
 * What a terminal is called until its agent names a prompt with no words to start from ("please").
 * @param {string | null} agent
 */
const agentName = agent => agentKind(agent).name;

/**
 * An agent that names its sessions itself (OpenCode) gave the terminal's session a name: it's the terminal's, as
 * Termilly's would be, unless the user named the terminal or turned naming off. Nothing is asked.
 * @param {Tab} tab
 * @param {string} title
 */
export function agentNamedTask(tab, title) {
  const session = sessionOf(tab);
  const name = shortName(title);
  if (!session || !name || !namedByTask(tab)) return;
  if (taskOf(tab, session)?.name !== name) setTaskName(tab, { session, name });
  endWaits(key(tab, session), name);
}

// The agent's name for the topic replaces the one before, unless a newer prompt was sent since or someone named it.
onHost(HOST.tasknameNamed, m => {
  const tab = state.tabs.get(m.id);
  const task = tab && taskOf(tab, m.session);
  const name = shortName(m.name);
  if (!tab || !task || !name || lastAsked.get(key(tab, m.session)) !== m.request || !namedByTask(tab)) return;
  if (name !== task.name) setTaskName(tab, { ...task, name });
  endWaits(key(tab, m.session), name);
});

/**
 * The name the agent gives the topic of its session's last prompt, once it comes (a worktree's branch waits for it,
 * js/worktreeopen.js); null at once when it wasn't asked, or when none comes within `ms`.
 * @param {Tab} tab
 * @param {number} ms
 * @returns {Promise<string | null>}
 */
export function agentTaskName(tab, ms) {
  const at = key(tab, sessionOf(tab));
  if (!lastAsked.has(at)) return Promise.resolve(null);
  return new Promise(resolve => {
    /** @param {string | null} name */
    const finish = name => {
      clearTimeout(timer);
      resolve(name);
    };
    const timer = setTimeout(() => {
      waiting.set(at, (waiting.get(at) ?? []).filter(done => done !== finish));
      resolve(null);
    }, ms);
    waiting.set(at, [...(waiting.get(at) ?? []), finish]);
  });
}

/**
 * The terminal menu's switch for naming this terminal by its task, while an agent runs in it and Settings name them.
 * @param {Tab} tab
 * @returns {import('./popups.js').MenuItem[]}
 */
export const taskNameItems = tab => (state.settings.agents.nameByTask && runningAgent(tab) && !tab.team
  ? [{
    id: 'nameByTask', label: 'Name by task', icon: ICONS.rename, checked: !tab.taskNameOff,
    action: () => {
      tab.taskNameOff = !tab.taskNameOff || undefined;
      emit(EVENTS.tab, tab);
      persist();
    },
  }]
  : []);
