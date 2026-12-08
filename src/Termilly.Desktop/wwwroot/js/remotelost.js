// @ts-check
// Other computers' terminals here that lost their connection (js/remotepc.js), each connected again once its computer
// is back and lists it.

/** A lost terminal's computer: away, back with the terminal, or back without it (closed there). */
export const REACH = Object.freeze({ away: 'away', back: 'back', closed: 'closed' });
/** @typedef {typeof REACH[keyof typeof REACH]} Reach */

/** How long after a loss it's tried again at the earliest: a computer sends its state often, and each is a chance. */
const AGAIN_MS = 3000;

/**
 * The lost terminals, by their tab's id.
 * @param {{ reach: (id: string) => Reach, again: (id: string) => void, later?: (run: () => void, ms: number) => void }} how
 *   `again` connects one; it ends in connected() or in add() again
 */
export function reconnects({ reach, again, later = (run, ms) => { setTimeout(run, ms); } }) {
  /** @type {Map<string, { ready: boolean }>} */
  const waiting = new Map();
  /** @param {string} id @param {{ ready: boolean }} wait */
  const attempt = (id, wait) => {
    if (!wait.ready || reach(id) !== REACH.back) return;
    wait.ready = false; // until this one fails
    again(id);
  };
  return {
    /** It lost its connection, or couldn't connect again. @param {string} id */
    add(id) {
      const wait = { ready: false };
      waiting.set(id, wait);
      later(() => {
        if (waiting.get(id) !== wait) return;
        wait.ready = true;
        attempt(id, wait);
      }, AGAIN_MS);
    },
    /** The computers changed: those that are back get their terminals. */
    check() {
      for (const [id, wait] of waiting) attempt(id, wait);
    },
    /** It shows its terminal there. Whether it was lost until now. @param {string} id */
    connected: id => waiting.delete(id),
    /** It closed here. @param {string} id */
    delete: id => waiting.delete(id),
    /** The ones lost now. */
    ids: () => [...waiting.keys()],
  };
}
