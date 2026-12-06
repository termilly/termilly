// @ts-check
// What a title bar button's right-click offers (js/toolbar.js): pinning it to the Quick bar, or unpinning it when it's
// there already. js/quickbar.js says which, and does it.

/** @typedef {import('./popups.js').MenuItem} MenuItem */

export const PIN_LABEL = 'Pin to the Quick bar';
export const UNPIN_LABEL = 'Unpin from the Quick bar';

/** Where a button is on the Quick bar when it isn't there. */
const NOT_THERE = -1;

/**
 * The entry for a button that's on the Quick bar or not. Unpinning asks where it is when picked (placeNow, below 0
 * when it's gone): the row may have changed while the menu was open, and then nothing else is taken off.
 * @param {{ pinned: boolean, icon: string, pin: () => unknown, placeNow: () => number, removeAt: (place: number) => unknown }} button
 * @returns {MenuItem & { action: () => unknown }}
 */
export function pinEntry({ pinned, icon, pin, placeNow, removeAt }) {
  if (!pinned) return { label: PIN_LABEL, icon, action: pin };
  const unpin = () => {
    const place = placeNow();
    if (place > NOT_THERE) removeAt(place);
  };
  return { label: UNPIN_LABEL, icon, action: unpin };
}
