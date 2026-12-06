// @ts-check
// Background tasks' output, live (Features/TaskOutputFeed.cs): whoever shows a task's output (the task viewer, a task
// window) follows its file here, and the host is told which files are followed. Each file's text is kept while
// anyone follows it: all of it, its end only past the limit.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { TASK_OUTPUT_LIMIT } from './constants.js';

/** How much of a file's text is kept (BackgroundTaskView.cs's TaskOutputLimits): its end past this. */
export const MAX_TEXT = TASK_OUTPUT_LIMIT.keptOutput;

/**
 * What a follower is told: the file's text now, and whether it started again (else only `added` is new).
 * @typedef {(text: string, added: string, reset: boolean) => void} OutputListener
 */

/** By file: its text and who follows it. @type {Map<string, { text: string, listeners: Set<OutputListener> }>} */
const followed = new Map();

const tellHost = () => send(PAGE.agentTaskOutputWatch, { paths: [...followed.keys()] });

/**
 * Follows a task's output file: the listener hears its text now (once the host has sent it) and each piece added.
 * Returns what stops following.
 * @param {string} path
 * @param {OutputListener} listener
 */
export function followOutput(path, listener) {
  let entry = followed.get(path);
  if (!entry) {
    entry = { text: '', listeners: new Set() };
    followed.set(path, entry);
    tellHost();
  } else if (entry.text) {
    listener(entry.text, entry.text, true);
  }
  entry.listeners.add(listener);
  const own = entry;
  return () => {
    own.listeners.delete(listener);
    if (own.listeners.size || followed.get(path) !== own) return;
    followed.delete(path);
    tellHost();
  };
}

/**
 * A file's text with a piece added, its end kept when too long.
 * @param {string} text
 * @param {string} added
 */
export const appended = (text, added) => {
  const all = text + added;
  return all.length > MAX_TEXT ? all.slice(all.length - MAX_TEXT) : all;
};

onHost(HOST.agentTaskOutput, m => {
  const entry = followed.get(m.path);
  if (!entry) return;
  entry.text = m.reset ? appended('', m.text) : appended(entry.text, m.text);
  for (const listener of entry.listeners) listener(entry.text, m.text, m.reset);
});
