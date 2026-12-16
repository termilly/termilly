// @ts-check
// A To do task named in a prompt by its id ("To do task kmx1"), as {{todo}} and todo: in the Chat view's box put it in:
// the agent reads the rest itself, so a long description never sits in the middle of the prompt. One note at the
// prompt's end says how to read and finish such tasks; the Chat view shows the prompt without it, the tasks as links.
// Pure, so the tests can load it on its own.

import { FINISH_LAST } from './todolist.js';

/** What goes before a task's id: an agent finds the task by it, and Termilly the prompt's tasks. */
const TASK_NAMED = 'To do task';
const MENTION = new RegExp(`${TASK_NAMED} ([a-z0-9]+)`, 'g');

/** The word in the Chat view's box that offers the open tasks: at the box's start or after a space, then what's typed. */
export const TODO_WORD = /(^|\s)todo *:(\S*)$/i;

/**
 * The note at the end of a prompt that names tasks: how the agent reads each one, and finishes it into Review.
 */
export const TASKS_NOTE = `Each "${TASK_NAMED} <id>" above is a task from my Termilly To do list: read it with the termilly MCP tool get_task, or run: termilly tasks show <id>. When you finish one, call the termilly MCP tool finish_task with it and a one-line summary, or run: termilly tasks done <id> --summary 'what you did'.${FINISH_LAST}`;
const NOTE_APART = '\n\n';

/** A task as a prompt names it. @param {string} id */
export const mentionOf = id => `${TASK_NAMED} ${id}`;

/**
 * Where a text names tasks, in its order.
 * @param {string} text
 * @returns {{ start: number, end: number, id: string }[]}
 */
export const mentionsIn = text => [...text.matchAll(MENTION)].map(m => ({ start: m.index, end: m.index + m[0].length, id: m[1] }));

/**
 * The tasks a text names, each once.
 * @param {string} text
 * @returns {string[]}
 */
export const tasksNamed = text => [...new Set(mentionsIn(text).map(m => m.id))];

/**
 * A prompt as it's sent: with the note at its end when it names a task, once.
 * @param {string} text
 */
export const withTasksNote = text => (tasksNamed(text).length && !text.includes(TASKS_NOTE) ? `${text.trimEnd()}${NOTE_APART}${TASKS_NOTE}` : text);

/**
 * A prompt as the Chat view shows it: without the note.
 * @param {string} text
 */
export const withoutTasksNote = text => (text.endsWith(TASKS_NOTE) ? text.slice(0, -TASKS_NOTE.length).trimEnd() : text);

/**
 * The tasks whose text has what's typed after todo:, case aside.
 * @template {{ text: string }} T
 * @param {T[]} choices
 * @param {string} typed
 * @returns {T[]}
 */
export const matchingChoices = (choices, typed) => choices.filter(c => c.text.toLowerCase().includes(typed.toLowerCase()));
