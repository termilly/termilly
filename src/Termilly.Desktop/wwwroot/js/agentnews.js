// @ts-check
// Lets out the finish of an agent that waited for its background work or its workers (js/newsheld.js), when it didn't go on
// by itself with what they brought.

import { state, on, starterHears, releaseNews, EVENTS } from './store.js';
import { GOES_ON_MS, staysHeld } from './newsheld.js';

/** The terminals whose agent may go on any moment. @type {WeakMap<Tab, ReturnType<typeof setTimeout>>} */
const mayGoOn = new WeakMap();

/** An agent changed, or its workers did: its news waits for it to go on, unless there's more to wait for. @param {Tab} tab */
function follow(tab) {
  clearTimeout(mayGoOn.get(tab));
  if (!tab.agent?.newsHeld || staysHeld(tab, state.tabs.values(), starterHears(tab))) return;
  mayGoOn.set(tab, setTimeout(() => releaseNews(tab), GOES_ON_MS));
}

on(EVENTS.agent, (/** @type {Tab | undefined} */ tab) => { if (tab) follow(tab); });
on(EVENTS.workers, follow);
