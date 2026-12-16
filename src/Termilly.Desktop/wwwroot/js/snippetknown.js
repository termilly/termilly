// @ts-check
// The values Termilly knows for a snippet's {{placeholders}}: the repository, its branch, the folder, the selection and
// so on, by name. A snippet that fills them in (snippetkinds.js fillsKnown) gets them without asking; one Termilly can't
// fill now (no repository, nothing selected) is asked for like any other, with why. Some can hold anything, quotes and
// ; included, which a shell would run: those are filled in prompts only, and asked for in a command. It imports only
// todolist.js, which imports nothing, so the tests can load it on its own; snippetvalues.js reads the values.

import { finishWords } from './todolist.js';

/** The names Termilly knows. */
export const NAME = Object.freeze({
  repo: 'repo', branch: 'branch', folder: 'folder', workspace: 'workspace', terminal: 'terminal', host: 'host',
  changedFiles: 'changedFiles', date: 'date', selection: 'selection', clipboard: 'clipboard', lastCommand: 'lastCommand',
  lastOutput: 'lastOutput', file: 'file', todo: 'todo', todoText: 'todo.text', todoItems: 'todo.items', todoId: 'todo.id',
});

/** The names, in the order the editor offers them. `command`: safe in a command too. */
export const KNOWN = Object.freeze([
  { name: NAME.repo, command: true, about: 'The repository the terminal is in' },
  { name: NAME.branch, command: true, about: 'Its current branch' },
  { name: NAME.folder, command: true, about: 'The terminal’s current folder' },
  { name: NAME.workspace, command: true, about: 'The workspace’s name' },
  { name: NAME.terminal, command: true, about: 'The terminal’s name' },
  { name: NAME.host, command: true, about: 'The SSH host the terminal is on' },
  { name: NAME.changedFiles, command: true, about: 'Files changed and not yet committed' },
  { name: NAME.date, command: true, about: 'Today, as 2026-12-10' },
  { name: NAME.selection, command: false, about: 'The text selected in the terminal' },
  { name: NAME.clipboard, command: false, about: 'What you last copied' },
  { name: NAME.lastCommand, command: false, about: 'The last command run in the terminal' },
  { name: NAME.lastOutput, command: false, about: 'Its output, the last 200 lines' },
  { name: NAME.file, command: false, about: 'The file open in the preview' },
  { name: NAME.todo, command: false, about: 'A To do task: its text, notes, sub-items and id' },
  { name: NAME.todoText, command: false, about: 'Only its text' },
  { name: NAME.todoItems, command: false, about: 'Only its sub-items' },
  { name: NAME.todoId, command: true, about: 'Only its id' },
]);

/** The task's names start with this: one task picked fills them all. */
export const TODO = NAME.todo;
/** lastOutput takes this many lines at most, the last ones. */
export const OUTPUT_LINES = 200;

/** @type {Map<string, { name: string, command: boolean, about: string }>} */
const byName = new Map(KNOWN.map(k => [k.name, k]));

/**
 * Whether Termilly knows a name, whatever kind of snippet uses it.
 * @param {string} name
 */
export const isKnown = name => byName.has(name);

/** What goes before a task's id in {{todo}}: an agent finds the task by it, and Termilly the prompt's task. */
const TASK_NAMED = 'To do task';

/**
 * Whether a To do task fills a name in.
 * @param {string} name
 */
export const isTodo = name => name === TODO || name.startsWith(`${TODO}.`);

/**
 * The names Termilly fills in for a snippet: the ones it knows that it uses, and in a command only the safe ones.
 * None for a snippet that doesn't fill them (it asks for every value, as snippets did before).
 * @param {string[]} names the snippet's placeholders' names
 * @param {{ fills: boolean, prompt: boolean }} snippet
 */
export const knownIn = (names, { fills, prompt }) =>
  fills ? names.filter(n => byName.get(n) && (prompt || byName.get(n)?.command)) : [];

/**
 * A task's sub-items as lines, ticked ones marked.
 * @param {{ text: string, done: boolean }[]} items
 */
export const itemsText = items => items.map(i => `${i.done ? '[x]' : '[ ]'} ${i.text}`).join('\n');

/**
 * What {{todo}} and its parts say for a task: the whole of it (text, notes, sub-items and a line with its id, so an
 * agent can read, tick and finish it with the To do tools), or one part.
 * @param {{ id: string, text: string }} task
 * @param {{ notes: string[], items: { text: string, done: boolean }[] }} parts its details' notes and sub-items
 * @returns {Record<string, string>}
 */
export function todoValues(task, { notes, items }) {
  const whole = [task.text, notes.join('\n'), itemsText(items), `${TASK_NAMED} ${task.id}. ${finishWords(task.id)}`].filter(Boolean).join('\n\n');
  return { [NAME.todo]: whole, [NAME.todoText]: task.text, [NAME.todoItems]: itemsText(items), [NAME.todoId]: task.id };
}

/**
 * The last lines of a text, at most `count`.
 * @param {string} text
 * @param {number} [count]
 */
export const lastLines = (text, count = OUTPUT_LINES) => text.split(/\r?\n/).slice(-count).join('\n');

/**
 * Today as the date variable gives it: year, month and day, in local time.
 * @param {Date} [now]
 */
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/**
 * The ids of the tasks a prompt's {{todo}}s were filled with, as todoValues names them.
 * @param {string} text
 * @returns {string[]}
 */
export const tasksNamed = text => [...new Set([...text.matchAll(new RegExp(`${TASK_NAMED} ([a-z0-9]+)`, 'g'))].map(m => m[1]))];

/** A {{todo}} still in a text (or {{todo.text}}, {{todo.items}}, {{todo.id}}): the task is yet to be picked. */
const TODO_TOKEN = /\{\{\s*(todo(?:\.(?:text|items|id))?)\s*(?:=[^}]*)?\}\}/g;

/**
 * Whether a text still has a {{todo}} in it.
 * @param {string} text
 */
export const hasTodo = text => new RegExp(TODO_TOKEN.source).test(text);

/**
 * A text with every {{todo}} in it filled in with a task's values; any other placeholder stays as it is.
 * @param {string} text
 * @param {Record<string, string>} values the task's (todoValues)
 */
export const fillTodo = (text, values) => text.replace(TODO_TOKEN, (token, name) => (Object.hasOwn(values, name) ? values[name] : token));
