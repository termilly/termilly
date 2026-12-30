// @ts-check
// Reads of agents' conversations, kept until the agent has done more: the sidebar draws often, and each draw asks. What
// was read last shows until newer is here. js/workspacenews.js and js/agenticread.js read so.

import { state, on, emit, EVENTS } from './store.js';

/** A conversation as it stands: whose, which one, how far it is, and how the host finds it (C#: StepsRequest). @typedef {{ id: string, session: string, mark: string, of: object }} Standing */

/** The agent has written down its prompt by then; it also keeps the reads of a busy agent apart. */
const READ_AFTER_MS = 1500;

/**
 * @template {Standing} S
 * @template T
 * @param {(what: S) => Promise<T>} read
 */
export function latestReads(read) {
  /** @type {Map<string, { session: string, mark: string, reading: boolean, value: T | undefined }>} */
  const known = new Map();
  const forget = (/** @type {string} */ id) => { known.delete(id); };
  on(EVENTS.tabClosed, (/** @type {Tab | undefined} */ tab) => { if (tab) forget(tab.id); });
  // One closed was opened again, or the history was cleared: nothing read of a closed one is kept past that.
  on(EVENTS.history, () => { for (const id of known.keys()) if (!state.tabs.has(id)) forget(id); });

  /** @param {S} what @param {boolean} again */
  function readSoon(what, again) {
    const had = known.get(what.id);
    const now = { session: what.session, mark: what.mark, reading: true, value: had?.session === what.session ? had.value : undefined };
    known.set(what.id, now);
    setTimeout(async () => {
      try {
        now.value = await read(what);
      } finally {
        now.reading = false;
      }
      emit(EVENTS.sidebar);
    }, again ? READ_AFTER_MS : 0);
  }

  return {
    /** What was read last, undefined before the first; newer is read meanwhile. @param {S} what */
    of(what) {
      const had = known.get(what.id);
      if (!had?.reading && had?.mark !== what.mark) readSoon(what, !!had);
      const now = known.get(what.id);
      // Of a conversation before this one, still being read: not its words.
      return now?.session === what.session ? now.value : undefined;
    },
    forget,
  };
}
