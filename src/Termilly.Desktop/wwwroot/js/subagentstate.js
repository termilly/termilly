// @ts-check
// A subagent row's state (js/subagents.js), on its own so store.js can count the running ones without importing the
// rows' module, which imports store.js.

/** A subagent row's state (also its class): running, done, or not known to have finished (the session ended). */
export const SUBAGENT_STATE = Object.freeze({ running: 'running', done: 'done', unknown: 'unknown' });
