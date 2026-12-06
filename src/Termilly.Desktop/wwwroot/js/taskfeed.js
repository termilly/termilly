// @ts-check
// Background tasks' output, live (Features/TaskOutputFeed.cs): whoever shows a task's output (the task viewer, a task
// window) follows its file here, and the host is told which files are followed. Each file's text is kept while anyone
// follows it, as a window on the file: its end, with what's added, and earlier parts as they're asked for. The window
// holds at most MAX_TEXT: reading back drops its end (it then no longer follows what's added, till Show latest), and
// new output drops its start. So all of a log can be read, however long, in bounded memory.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { TASK_OUTPUT_LIMIT } from './constants.js';

/** The most of a file's text kept at once (BackgroundTaskView.cs's TaskOutputLimits). */
export const MAX_TEXT = TASK_OUTPUT_LIMIT.keptOutput;
/** How long one piece grows as output is added to it: pieces are what the window drops, whole. */
const PIECE = TASK_OUTPUT_LIMIT.pieceBytes;

/** What a window's change means for whoever shows it: draw it all again, or add `added` at its end. */
export const OUTPUT_CHANGE = Object.freeze({ whole: 'whole', added: 'added', earlier: 'earlier' });

/**
 * A file's text as the page holds it: pieces in order, each from byte `at` in the file, and whether they reach its
 * end (what's added is then added here).
 * @typedef {{ chunks: Array<{ at: number, text: string }>, live: boolean }} OutputWindow
 */

/**
 * What a follower is told: the window and how it changed. For `earlier`, `added` is the text put before what was
 * shown, and `cutEnd` whether its end went.
 * @typedef {(window: OutputWindow, change: { kind: string, added: string, cutEnd: boolean }) => void} OutputListener
 */

/** @returns {OutputWindow} */
export const newWindow = () => ({ chunks: [], live: true });
/** @param {OutputWindow} win */
export const textOf = win => win.chunks.map(c => c.text).join('');
/** Whether the file has text before the window's. @param {OutputWindow} win */
export const hasEarlier = win => (win.chunks[0]?.at ?? 0) > 0;
/** @param {OutputWindow} win */
const sizeOf = win => win.chunks.reduce((n, c) => n + c.text.length, 0);

/**
 * The host sent a file's end (reset) or what was added to it: the window's change, or null when it's reading back.
 * @param {OutputWindow} win
 * @param {{ text: string, reset: boolean, at: number }} m
 */
export function received(win, m) {
  if (m.reset) {
    win.chunks = [{ at: m.at, text: m.text }];
    win.live = true;
    return OUTPUT_CHANGE.whole;
  }
  if (!win.live) return null;
  const last = win.chunks.at(-1);
  if (last && last.text.length + m.text.length <= PIECE) last.text += m.text;
  else win.chunks.push({ at: m.at, text: m.text });
  let cut = false;
  while (win.chunks.length > 1 && sizeOf(win) > MAX_TEXT) {
    win.chunks.shift();
    cut = true;
  }
  return cut ? OUTPUT_CHANGE.whole : OUTPUT_CHANGE.added;
}

/**
 * The host sent text from before the window's: it goes first, and past the limit the window's end goes. Whether it
 * was taken (it's late, for a window that has moved since, when not).
 * @param {OutputWindow} win
 * @param {{ text: string, at: number, before: number }} m
 */
export function receivedEarlier(win, m) {
  if (!win.chunks.length || win.chunks[0].at !== m.before) return null;
  win.chunks.unshift({ at: m.at, text: m.text });
  let cutEnd = false;
  while (win.chunks.length > 1 && sizeOf(win) > MAX_TEXT) {
    win.chunks.pop();
    win.live = false;
    cutEnd = true;
  }
  return { cutEnd };
}

/** By file: its window and who follows it. @type {Map<string, { window: OutputWindow, listeners: Set<OutputListener> }>} */
const followed = new Map();

const tellHost = () => send(PAGE.agentTaskOutputWatch, { paths: [...followed.keys()] });

/**
 * Follows a task's output file: the listener hears its text now (once the host has sent it) and each change.
 * Returns what stops following.
 * @param {string} path
 * @param {OutputListener} listener
 */
export function followOutput(path, listener) {
  let entry = followed.get(path);
  if (!entry) {
    entry = { window: newWindow(), listeners: new Set() };
    followed.set(path, entry);
    tellHost();
  } else if (entry.window.chunks.length) {
    listener(entry.window, { kind: OUTPUT_CHANGE.whole, added: '', cutEnd: false });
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

/** Asks for the text before what a followed file's window has. @param {string} path */
export function showEarlier(path) {
  const win = followed.get(path)?.window;
  if (win && hasEarlier(win)) send(PAGE.agentTaskOutputEarlier, { path, before: win.chunks[0].at });
}

/** Asks for a followed file's end again: its window follows what's added from there. @param {string} path */
export const showLatest = path => send(PAGE.agentTaskOutputLatest, { path });

/**
 * @param {{ window: OutputWindow, listeners: Set<OutputListener> }} entry
 * @param {{ kind: string, added: string, cutEnd: boolean }} change
 */
const tell = (entry, change) => { for (const listener of entry.listeners) listener(entry.window, change); };

onHost(HOST.agentTaskOutput, m => {
  const entry = followed.get(m.path);
  const kind = entry && received(entry.window, m);
  if (entry && kind) tell(entry, { kind, added: m.text, cutEnd: false });
});

onHost(HOST.agentTaskOutputEarlier, m => {
  const entry = followed.get(m.path);
  const taken = entry && receivedEarlier(entry.window, m);
  if (entry && taken) tell(entry, { kind: OUTPUT_CHANGE.earlier, added: m.text, cutEnd: taken.cutEnd });
});
