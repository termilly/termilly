// @ts-check
// What the Chat view's box offers besides commands and files (js/compactinput.js): its saved prompts after
// "snippet:", and, while a prompt put in it still has a {{todo}}, the To do tasks to fill it with.

import { allSnippets, runSnippet } from './snippets.js';
import { isPrompt } from './snippetkinds.js';
import { SNIPPET_PREFIX, matchSnippets } from './snippetmatch.js';
import { hasTodo, fillTodo } from './snippetknown.js';
import { valuesOfTask } from './snippetvalues.js';
import { taskChoices } from './snippettasks.js';
import { mentionOf } from './todomention.js';
import { findTask } from './todo.js';

/** "snippet:" and what's typed after it, as the box's whole text before the caret. */
export const SNIPPET_WORD = new RegExp(`^${SNIPPET_PREFIX}(\\S*)$`, 'i');
/** A pick's first line of a prompt is cut to this many characters. */
const DETAIL_CHARS = 80;

/**
 * The prompts whose name matches what's typed after "snippet:", for the box's list.
 * @param {Tab} tab
 * @param {string} typed
 * @returns {{ value: string, label: string, detail: string }[]}
 */
export function promptPicks(tab, typed) {
  return matchSnippets(allSnippets(tab).filter(isPrompt), typed)
    .map(s => ({ value: s.id, label: s.name, detail: s.description || s.command.split('\n')[0].slice(0, DETAIL_CHARS) }));
}

/**
 * Puts a picked prompt in the box (its run form first when it asks for values); its {{todo}} stays for the task list.
 * False when it didn't go in (the run form was cancelled).
 * @param {Tab} tab
 * @param {string} id
 */
export async function usePrompt(tab, id) {
  const snippet = allSnippets(tab).find(s => s.id === id);
  return !!snippet && !!(await runSnippet(snippet, { tab, enter: false }));
}

/**
 * The tasks to fill a {{todo}} with, while the box has one.
 * @param {string} text the box's text
 * @returns {{ value: string, label: string, detail: string }[]}
 */
export const taskPicks = text => (hasTodo(text) ? taskChoices().map(c => taskPick(c, c.id)) : []);

/**
 * Keep all open tasks so tag counts stay stable as the search changes.
 */
export const taskWordPicks = () => taskChoices().map(c => ({
  text: c.text, value: mentionOf(c.id), detail: taskDetail(c), tags: c.tags,
}));

/** @param {import('./snippettasks.js').TaskChoice} c */
const taskDetail = c => [c.where, c.items].filter(Boolean).join(' · ');

/**
 * A task in the box's list: its text, where it is and how far its sub-items are.
 * @param {import('./snippettasks.js').TaskChoice} c
 * @param {string} value what picking it puts in
 */
const taskPick = (c, value) => ({ value, label: c.text, detail: taskDetail(c) });

/**
 * The box's text with its {{todo}}s filled in with a task's values; as it was when the task is gone.
 * @param {string} text
 * @param {string} id
 */
export function withTask(text, id) {
  const found = findTask(id);
  return found ? fillTodo(text, valuesOfTask(found.task)) : text;
}
