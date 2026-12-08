// @ts-check
// The rows of the menus on Minimal's buttons, in the strip (js/stripbuttons.js) and in the floating dock (js/dock.js):
// where the buttons are, and the dock's edge and hiding. What's on screen and what a pick does come in as arguments.

import { SEPARATOR } from './popups.js';
import { DOCK_SIDE } from './dom.js';
import { SETTING_VALUES } from './constants.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./store.js').DockState} DockState */

const { minimalButtons } = SETTING_VALUES;

/** The setting that says where the buttons are, as js/preferences.js setSetting names it. */
export const PLACE_SETTING = 'interface.minimalButtons';

/** The edges the dock can be on, in order. */
const EDGES = /** @type {const} */ ([[DOCK_SIDE.top, 'Top'], [DOCK_SIDE.bottom, 'Bottom'], [DOCK_SIDE.left, 'Left'], [DOCK_SIDE.right, 'Right']]);

/**
 * Where Minimal's buttons are: in the strip or in a floating dock.
 * @param {boolean} inStrip
 * @param {(value: string) => void} pick
 * @returns {MenuEntry[]}
 */
export const placeRows = (inStrip, pick) => [
  { label: 'Buttons in the strip', picked: inStrip, action: () => pick(minimalButtons.strip) },
  { label: 'Buttons in a floating dock', picked: !inStrip, action: () => pick(minimalButtons.dock) },
];

/**
 * The floating dock's own rows: the edge it's on, and whether it hides.
 * @param {{ side: string, hides: boolean, set: (change: Partial<DockState>) => void }} dock
 * @returns {MenuEntry[]}
 */
export const dockRows = ({ side, hides, set }) => [
  ...EDGES.map(([edge, label]) => ({ label, picked: edge === side, action: () => set({ side: edge }) })),
  SEPARATOR,
  { label: 'Hide when not in use', checked: hides, action: () => set({ hide: !hides }) },
];

/**
 * One menu of the parts that are there, a line between them.
 * @param {{ pin?: MenuEntry, place?: MenuEntry[], dock?: MenuEntry[] }} parts
 * @returns {MenuEntry[]}
 */
export function minimalMenu({ pin, place = [], dock = [] }) {
  const there = [pin ? [pin] : [], place, dock].filter(part => part.length);
  return there.flatMap((part, i) => (i ? [SEPARATOR, ...part] : part));
}
