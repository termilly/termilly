// @ts-check
// Lets out the finish of an agent that waited for its background work or its workers (js/newsheld.js), when it didn't go on
// by itself with what they brought; and a worker's, when its starter left before it heard.

import { state, on, starterHears, releaseNews, runningAgent, runningBackground, EVENTS } from './store.js';
import { AGENT_STATE } from './constants.js';
import { GOES_ON_MS, staysHeld } from './newsheld.js';

/** The terminals whose agent may go on any moment. @type {WeakMap<Tab, ReturnType<typeof setTimeout>>} */
const mayGoOn = new WeakMap();
/** The finish (its time) of each worker whose starter has taken a turn since: it was heard. @type {WeakMap<Tab, number | undefined>} */
const heard = new WeakMap();
/** What a starter's agent says once it took in what was typed to it. */
const TOOK_IN = new Set(/** @type {string[]} */ ([AGENT_STATE.working, AGENT_STATE.done]));

/** Whether a terminal's held finish has nothing left to wait for but its agent going on. @param {Tab} tab */
const mayLetOut = tab => !!tab.agent?.newsHeld && !runningBackground(tab) && !staysHeld(tab, state.tabs.values(), starterHears(tab))
  && !(heard.has(tab) && heard.get(tab) === tab.agent.at);

/** Something a finish waits for changed: it's let out after a while, unless there's more to wait for by then. @param {Tab} tab */
function follow(tab) {
  clearTimeout(mayGoOn.get(tab));
  if (mayLetOut(tab)) mayGoOn.set(tab, setTimeout(() => { if (mayLetOut(tab)) releaseNews(tab); }, GOES_ON_MS));
}

/** The agent that started workers changed or left: their finishes are heard, or come out. @param {Tab} starter */
function followWorkers(starter) {
  const hears = state.tabs.has(starter.id) && !!runningAgent(starter);
  for (const tab of state.tabs.values()) {
    if (tab.worker?.parent !== starter.id || !tab.agent?.newsHeld) continue;
    if (!hears) follow(tab);
    else if (TOOK_IN.has(starter.agent?.state ?? '')) heard.set(tab, tab.agent.at);
  }
}

on(EVENTS.agent, (/** @type {Tab | undefined} */ tab) => {
  if (!tab) return;
  follow(tab);
  followWorkers(tab);
});
on(EVENTS.workers, follow);
on(EVENTS.tasks, follow);
on(EVENTS.tabClosed, followWorkers);
