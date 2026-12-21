// @ts-check
// A git clone typed in a shell, in the status bars like New workspace's own (js/clones.js): shell integration says
// the command started (js/commands.js), and while it runs git's progress line is read from the terminal's screen,
// where each update writes over the last. Only terminals that clone are read, and only while they do.

import { on, state, EVENTS } from './store.js';
import { clonedName, parseProgress, cloningInto } from './cloneprogress.js';
import { startClone, cloneLine, endClone, cloneOfTab, CLONE_FROM, CLONE_STATUS } from './clones.js';

/** How often a cloning terminal's screen is read, in ms: git itself updates about once a second. */
const READ_EVERY_MS = 500;
/** The rows read: the cursor's, and the one above for a line git ended with a new line. */
const ROWS_READ = 2;
/** The exit code of a command stopped with Ctrl+C (128 + SIGINT): stopped, not failed. */
const STOPPED_CODE = 130;

/** @type {ReturnType<typeof setInterval> | null} */
let timer = null;

/** The running shell clones' terminals. */
const cloningTabs = () => [...state.tabs.values()].filter(tab => cloneOfTab(tab.id)?.status === CLONE_STATUS.running);

/** @param {Tab} tab */
function readProgress(tab) {
  const clone = cloneOfTab(tab.id);
  const buffer = tab.view?.term?.buffer.active;
  if (!clone || !buffer) return;
  const row = buffer.baseY + buffer.cursorY;
  // The newest row that says something of the clone: the one above only while the cursor's is still empty.
  for (let y = row; y > row - ROWS_READ; y--) {
    const text = buffer.getLine(y)?.translateToString(true).trim() ?? '';
    if (parseProgress(text) || cloningInto(text)) return void cloneLine(clone, text);
  }
}

function readAll() {
  const tabs = cloningTabs();
  for (const tab of tabs) readProgress(tab);
  if (!tabs.length && timer) {
    clearInterval(timer);
    timer = null;
  }
}

on(EVENTS.commandStarted, (/** @type {Tab} */ tab) => {
  const name = clonedName(tab.running?.command ?? '');
  if (!name) return;
  startClone({ name, from: CLONE_FROM.terminal, tabId: tab.id });
  timer ??= setInterval(readAll, READ_EVERY_MS);
});

on(EVENTS.commandEnding, (/** @type {{ tab: Tab, exitCode: number | null }} */ { tab, exitCode }) => {
  const clone = cloneOfTab(tab.id);
  if (clone?.status !== CLONE_STATUS.running) return;
  readProgress(tab);
  endClone(clone, { ok: !exitCode, stopped: exitCode === STOPPED_CODE, message: exitCode ? `git ended with code ${exitCode}.` : null });
});

// A terminal closed while it cloned: the clone went with it.
on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => {
  const clone = cloneOfTab(tab.id);
  if (clone) endClone(clone, { ok: false, stopped: true });
});
