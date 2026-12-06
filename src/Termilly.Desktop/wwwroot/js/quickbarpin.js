// @ts-check
// What a title bar button's right-click offers (js/toolbar.js): pinning it to the Quick bar, or unpinning it when it's
// there already. js/quickbar.js says which, and does it.

/** @typedef {import('./popups.js').MenuItem} MenuItem */

export const PIN_LABEL = 'Pin to the Quick bar';
export const UNPIN_LABEL = 'Unpin from the Quick bar';

/**
 * The entry for a button that's on the Quick bar or not.
 * @param {{ pinned: boolean, icon: string, pin: () => unknown, unpin: () => unknown }} button
 * @returns {MenuItem & { action: () => unknown }}
 */
export const pinEntry = ({ pinned, icon, pin, unpin }) => (pinned
  ? { label: UNPIN_LABEL, icon, action: unpin }
  : { label: PIN_LABEL, icon, action: pin });
