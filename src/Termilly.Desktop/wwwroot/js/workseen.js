// @ts-check
// What an agent's worktree branch held when its done card last looked (js/worktreedone.js): what closing its terminal
// keeps of how it ended (js/closedorigin.js) reads it here, without the card.

/** @type {WeakMap<Tab, import('./worktreedonerules.js').Work | null>} */
const seen = new WeakMap();

/** @param {Tab} tab @param {import('./worktreedonerules.js').Work | null} work null: it couldn't be told */
export const sawWork = (tab, work) => void seen.set(tab, work);

/** @param {Tab} tab */
export const workSeen = tab => seen.get(tab) ?? null;
