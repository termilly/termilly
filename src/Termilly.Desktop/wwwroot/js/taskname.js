// @ts-check
// Agent terminals named by their task. While the user gives a terminal no name of its own, its agent's session is called
// after what it works on, in up to three words, in place of "Claude Code" or "Codex" (store.js tabTitle). The first
// prompt's words name it at once; then Claude Code's own title for its topic, or else a name its agent gives the first
// prompt (Features/TaskNames.cs), replaces them. A name is given once a session: a new session (/clear) is named again.

import { state, emit, on, persist, runningAgent, showsAgentName, EVENTS } from './store.js';
import { send, onHost } from './host.js';
import { PAGE, HOST } from './protocol.js';
import { HOOK_EVENT } from './constants.js';
import { agentKind } from './agentkinds.js';
import { ICONS } from './ui.js';

const MAX_WORDS = 3;
/** How long after Claude Code's first turn ends its title may still come, before it's asked for a name instead. */
export const TITLE_WAIT_MS = 5000;
/** Longer, a name crowds the sidebar's row: words are dropped from its end, and one long word is cut. */
const MAX_LENGTH = 32;

/** Where a terminal's task name came from: the prompt's first words, its agent's answer, or the agent's own title. */
export const TASK_NAME_FROM = Object.freeze({ words: 'words', model: 'model', agent: 'agent' });

/** Words a prompt often starts with that say nothing of its task, skipped when its first words name it. */
const FILLER = new Set(['please', 'pls', 'hey', 'hi', 'ok', 'okay', 'so', 'now', 'can', 'could', 'would', 'will', 'you',
  'lets', "let's", 'i', "i'd", 'we', 'want', 'need', 'like', 'to', 'help', 'me']);

/** Signs around a word, and a title's leading spinner or mark ("✳ Fix login"), which aren't part of a name. */
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const LEADING_MARKS = /^[^\p{L}\p{N}]+/u;

/**
 * Up to three words of a text, without the signs around them, at most MAX_LENGTH characters; null when nothing is left.
 * @param {string} text
 */
export function shortName(text) {
  const words = text.split(/\s+/).map(w => w.replace(EDGES, '')).filter(Boolean).slice(0, MAX_WORDS);
  while (words.length > 1 && words.join(' ').length > MAX_LENGTH) words.pop();
  return words.join(' ').slice(0, MAX_LENGTH) || null;
}

/**
 * A prompt's first words that say something, as a name ("Fix the login page" from "please fix the login page"), or null.
 * @param {string} prompt
 */
export function firstWords(prompt) {
  const words = (prompt.trim().split(/\r?\n/)[0] ?? '').split(/\s+/);
  const start = words.findIndex(w => !FILLER.has(w.toLowerCase().replaceAll('’', "'").replace(EDGES, '')));
  const name = start < 0 ? null : shortName(words.slice(start).join(' '));
  return name && name[0].toUpperCase() + name.slice(1);
}

/**
 * The name a title gives a task (Claude Code's "✳ Fix Login Bug"), or null for none or the agent's own name.
 * @param {string} title
 * @param {string} kind the agent (AGENT_KIND)
 */
export function titleName(title, kind) {
  const name = shortName(title.replace(LEADING_MARKS, ''));
  return name && name !== agentKind(kind).name ? name : null;
}

/**
 * Whether the terminal is named by its task now: the setting and its own switch are on, the user gave it no name, and it
 * shows its agent's name (a server's terminal is called after the server). A team member's terminal is named by its run.
 * @param {Tab} tab
 */
const namedByTask = tab => !!state.settings.agents.nameByTask && !tab.taskNameOff && !tab.name && !tab.virtual && !tab.team
  && showsAgentName(tab);

/** The session its agent runs now, as hooks reported it (main.js keeps the last one when a report doesn't say). */
const sessionOf = (/** @type {Tab} */ tab) => tab.agent?.session ?? null;

/** @param {Tab} tab @param {TaskName} task */
function setTaskName(tab, task) {
  tab.taskName = task;
  emit(EVENTS.tab, tab);
  persist();
}

/**
 * Asks the terminal's agent for a name for its first prompt, once, while its words still name it (the host asks only
 * Claude Code and Codex). An agent in WSL or on another computer runs under another sign-in, so it isn't asked by this one.
 * @param {Tab} tab
 * @param {string} prompt
 */
function askAgent(tab, prompt) {
  const task = tab.taskName;
  const agent = runningAgent(tab);
  if (!task || task.asked || task.from !== TASK_NAME_FROM.words || task.session !== sessionOf(tab) || !agent || tab.agent?.remote
    || !namedByTask(tab)) return;
  task.asked = true;
  send(PAGE.tasknameAsk, { id: tab.id, session: task.session, agent, prompt });
}

/** First prompts by terminal, until their agent is asked about them (not kept: a restart names from the title only). */
const firstPrompts = new WeakMap();

/**
 * An agent's report (main.js): a session's first prompt names the terminal by its first words, and asks Codex for a name
 * at once. Claude Code names its topic in its title, so it's asked only when its first turn ends without one.
 * @param {Tab} tab
 * @param {{ event?: string, prompt?: string | null, session?: string | null }} m
 */
export function taskNameReport(tab, m) {
  if (!namedByTask(tab)) return;
  const session = sessionOf(tab);
  const task = tab.taskName;
  if (m.event === HOOK_EVENT.userPromptSubmit && m.prompt && (!task || task.session !== session)) {
    const name = firstWords(m.prompt);
    if (!name) return;
    setTaskName(tab, { session, name, from: TASK_NAME_FROM.words });
    if (agentKind(runningAgent(tab)).titlesItsTopic) firstPrompts.set(tab, m.prompt);
    else askAgent(tab, m.prompt);
  } else if (m.event === HOOK_EVENT.stop && task?.session === session && firstPrompts.has(tab)) {
    // Its title comes through the terminal's output, which may follow this report: asked only if none came meanwhile.
    const prompt = firstPrompts.get(tab);
    firstPrompts.delete(tab);
    setTimeout(() => askAgent(tab, prompt), TITLE_WAIT_MS);
  }
}

/**
 * A title set by an agent that names its topic (Claude Code): the topic names the terminal, in place of the first words or
 * the agent's answer, once a session.
 * @param {Tab} tab
 * @param {string} title
 */
export function taskNameTitled(tab, title) {
  const task = tab.taskName;
  const kind = runningAgent(tab);
  if (!task || task.from === TASK_NAME_FROM.agent || !kind || !agentKind(kind).titlesItsTopic || !namedByTask(tab)
    || task.session !== sessionOf(tab)) return;
  const name = titleName(title, kind);
  if (!name) return;
  firstPrompts.delete(tab);
  setTaskName(tab, { ...task, name, from: TASK_NAME_FROM.agent });
}

on(EVENTS.terminalTitle, (/** @type {{ tab: Tab, title: string }} */ { tab, title }) => taskNameTitled(tab, title));

// The agent's name for the first prompt replaces its first words, unless a title named the task meanwhile.
onHost(HOST.tasknameNamed, m => {
  const tab = state.tabs.get(m.id);
  const task = tab?.taskName;
  const name = shortName(m.name);
  if (!tab || !task || !name || task.session !== m.session || task.session !== sessionOf(tab) || task.from !== TASK_NAME_FROM.words
    || !namedByTask(tab)) return;
  setTaskName(tab, { ...task, name, from: TASK_NAME_FROM.model });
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
