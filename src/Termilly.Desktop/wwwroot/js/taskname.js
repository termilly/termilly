// @ts-check
// Agent terminals named by their task. While the user gives a terminal no name of its own, its agent's session is called
// after the first three words of its first prompt, in place of "Claude Code" or "Codex" (store.js tabTitle). Only the
// prompt is read, never the conversation: a name from the whole context said less about what was asked. A name is given
// once a session: a new session (/clear) is named again by its own first prompt.

import { state, emit, persist, runningAgent, showsAgentName, EVENTS } from './store.js';
import { HOOK_EVENT } from './constants.js';
import { ICONS } from './ui.js';

const MAX_WORDS = 3;
/** Longer, a name crowds the sidebar's row: words are dropped from its end, and one long word is cut. */
const MAX_LENGTH = 32;

/** Words a prompt often starts with that say nothing of its task, skipped when its first words name it. */
const FILLER = new Set(['please', 'pls', 'hey', 'hi', 'ok', 'okay', 'so', 'now', 'can', 'could', 'would', 'will', 'you',
  'lets', "let's", 'i', "i'd", 'we', 'want', 'need', 'like', 'to', 'help', 'me']);

/** Signs around a word, which aren't part of a name. */
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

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
 * A prompt's first words that say something, as a name ("Fix the login" from "please fix the login page"), or null.
 * @param {string} prompt
 */
export function firstWords(prompt) {
  const words = (prompt.trim().split(/\r?\n/)[0] ?? '').split(/\s+/);
  const start = words.findIndex(w => !FILLER.has(w.toLowerCase().replaceAll('’', "'").replace(EDGES, '')));
  const name = start < 0 ? null : shortName(words.slice(start).join(' '));
  return name && name[0].toUpperCase() + name.slice(1);
}

/**
 * Whether the terminal is named by its task now: the setting and its own switch are on, the user gave it no name, and it
 * shows its agent's name (a server's terminal is called after the server). A team member's terminal is named by its run.
 * @param {Tab} tab
 */
const namedByTask = tab => !!state.settings.agents.nameByTask && !tab.taskNameOff && !tab.name && !tab.virtual && !tab.team
  && showsAgentName(tab);

/**
 * An agent's report (main.js): a session's first prompt names the terminal by its first words. The session is the one
 * main.js keeps in tab.agent, which stays the last one when a report doesn't say.
 * @param {Tab} tab
 * @param {{ event?: string, prompt?: string | null }} m
 */
export function taskNameReport(tab, m) {
  if (m.event !== HOOK_EVENT.userPromptSubmit || !m.prompt || !namedByTask(tab)) return;
  const session = tab.agent?.session ?? null;
  if (tab.taskName && tab.taskName.session === session) return;
  const name = firstWords(m.prompt);
  if (!name) return;
  tab.taskName = { session, name };
  emit(EVENTS.tab, tab);
  persist();
}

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
