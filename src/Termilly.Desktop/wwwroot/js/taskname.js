// @ts-check
// Agent terminals named by their task. While the user gives a terminal no name of its own, its agent's session is called
// after its first prompt, in place of "Claude Code" or "Codex" (store.js tabTitle): the prompt's first words at once,
// then the name in a few words its agent gives that prompt ("Release notes for 1.11.0", Features/TaskNames.cs). Only the
// prompt is read, never the conversation: a name from the whole context said less about what was asked. A name is given
// once a session: a new session (/clear) is named again by its own first prompt.

import { state, emit, persist, runningAgent, showsAgentName, EVENTS } from './store.js';
import { send, onHost } from './host.js';
import { PAGE, HOST } from './protocol.js';
import { HOOK_EVENT } from './constants.js';
import { ICONS } from './ui.js';
import { agentKind } from './agentkinds.js';

/** The first words a name starts as, until the agent's name comes. */
const FIRST_WORDS = 3;
/** The words the agent's name may have. */
const MAX_WORDS = 5;
/** Longer, a name crowds the sidebar's row: words are dropped from its end, and one long word is cut. */
const MAX_LENGTH = 40;
/** The sessions whose names a terminal keeps, so one resumed is called as before (as many as myprompts.js keeps). */
const KEPT_NAMES = 20;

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

/**
 * A prompt's first words that say something, as a name ("Fix the login" from "please fix the login page"), or null.
 * @param {string} prompt
 */
export function firstWords(prompt) {
  const words = (prompt.trim().split(/\r?\n/)[0] ?? '').split(/\s+/);
  const start = words.findIndex(w => !FILLER.has(w.toLowerCase().replaceAll('’', "'").replace(EDGES, '')));
  const name = start < 0 ? null : shortName(words.slice(start).join(' '), FIRST_WORDS);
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

/** @param {Tab} tab @param {TaskName} task the session's name, new or changed */
function setTaskName(tab, task) {
  tab.taskNames = [...(tab.taskNames ?? []).filter(t => t.session !== task.session), task].slice(-KEPT_NAMES);
  emit(EVENTS.tab, tab);
  persist();
}

/**
 * An agent's report (main.js): a session's first prompt names it by its first words, and while the terminal is named by
 * its task its agent is asked for a name for that prompt (the host asks only Claude Code and Codex). The first prompt is
 * kept as the session's even while the terminal has a name of its own, so a later prompt is never taken for it. An agent
 * in WSL or on another computer runs under another sign-in, so this computer's isn't asked: it keeps the first words.
 * @param {Tab} tab
 * @param {{ event?: string, prompt?: string | null }} m
 */
export function taskNameReport(tab, m) {
  if (m.event !== HOOK_EVENT.userPromptSubmit || !m.prompt || !state.settings.agents.nameByTask || tab.virtual || tab.team) return;
  const session = sessionOf(tab);
  if (taskOf(tab, session)) return;
  const agent = runningAgent(tab);
  setTaskName(tab, { session, name: firstWords(m.prompt) ?? agentName(agent) });
  if (agent && !tab.agent?.remote && namedByTask(tab)) send(PAGE.tasknameAsk, { id: tab.id, session, agent, prompt: m.prompt });
}

/**
 * What a terminal is called until its agent names a prompt with no words to start from ("please").
 * @param {string | null} agent
 */
const agentName = agent => agentKind(agent).name;

// The agent's name for the first prompt replaces its first words, while it's still that session's and nobody named it.
onHost(HOST.tasknameNamed, m => {
  const tab = state.tabs.get(m.id);
  const name = shortName(m.name);
  if (!tab || !name || !taskOf(tab, m.session) || !namedByTask(tab)) return;
  setTaskName(tab, { session: m.session, name });
});

/**
 * The terminal menu's switch for naming this terminal by its task, while an agent runs in it and Settings name them.
 * @param {Tab} tab
 * @returns {import('./popups.js').MenuItem[]}
 */
export const taskNameItems = tab => (state.settings.agents.nameByTask && runningAgent(tab) && !tab.team
  ? [{
    label: 'Name by task', icon: ICONS.rename, checked: !tab.taskNameOff,
    action: () => {
      tab.taskNameOff = !tab.taskNameOff || undefined;
      emit(EVENTS.tab, tab);
      persist();
    },
  }]
  : []);
