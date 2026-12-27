// @ts-check
// An agent that asks something as it starts, before its first report: Codex's "Trust this folder?", whose hooks say
// nothing until its first prompt. The Chat view shows it as a card (js/compact.js); noted here, off the terminal's
// screen, so its mark in the sidebar and on its pane says it needs the user too (store.js activityOf).

import { on, activityChanged, runningAgent, runsClaude, EVENTS } from './store.js';
import { startQuestion } from './compact.js';

/** The screen is read at most this often. */
const READ_DELAY_MS = 150;

/** @type {WeakSet<Tab>} */
const waiting = new WeakSet();

/** Whether an agent that hasn't reported yet runs in it. @param {Tab} tab */
const starts = tab => !!runningAgent(tab) && !runsClaude(tab);

/** @param {Tab} tab */
function readScreen(tab) {
  waiting.delete(tab);
  const asks = starts(tab) && !tab.replaying && !!startQuestion(tab);
  if (asks === !!tab.startAsks) return;
  tab.startAsks = asks;
  activityChanged(tab, true);
}

/** Read soon, while its agent starts; once it has reported or gone, only to forget what it asked. @param {Tab} tab */
function screenChanged(tab) {
  if (waiting.has(tab) || !(tab.startAsks || starts(tab))) return;
  waiting.add(tab);
  setTimeout(() => readScreen(tab), READ_DELAY_MS);
}

on(EVENTS.terminalOpened, (/** @type {Tab} */ tab) => tab.view?.term?.onWriteParsed(() => screenChanged(tab)));
// The host may see which program runs only after it drew its question; its first report ends it.
on(EVENTS.tab, tab => { if (tab) screenChanged(tab); });
on(EVENTS.agent, screenChanged);
