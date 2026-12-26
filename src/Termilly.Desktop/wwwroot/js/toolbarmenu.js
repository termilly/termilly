// @ts-check
// The toolbar's right-click menu, the same wherever its buttons are: the title bar (shown, or hidden in any Toolbar
// style, its logo in the sidebar too), a strip on another edge, Minimal's strip and Minimal's floating dock. On a button
// it starts with pinning that one to the Quick bar. What the layout in use doesn't have is greyed out, not left out.

import { state, persist, emit, EVENTS } from './store.js';
import { showMenu, SEPARATOR } from './popups.js';
import { setSetting, updateSettings } from './preferences.js';
import { isMinimal, LAYOUT_SETTING } from './panebar.js';
import { LAYOUT_OPTIONS, TOOLBAR_STYLE_PICK } from './settings/appearancepictures.js';
import { DOCK_SIDE } from './dom.js';
import { SETTING_VALUES } from './constants.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./store.js').DockState} DockState */

const { layout, minimalButtons, toolbarStyle } = SETTING_VALUES;
/** The settings group these choices are kept in, and two of them by their path. */
const INTERFACE = 'interface';
const PLACE_SETTING = 'interface.minimalButtons';
const QUICK_BAR_SETTING = 'interface.minimalQuickBar';

/** The edges the dock can be on, in order. */
const EDGES = /** @type {const} */ ([[DOCK_SIDE.top, 'Top'], [DOCK_SIDE.bottom, 'Bottom'], [DOCK_SIDE.left, 'Left'], [DOCK_SIDE.right, 'Right']]);

/** Whether Minimal's buttons are in the strip (the setting, or what it follows when it was never set). */
export const buttonsInStrip = () => (state.settings.interface.minimalButtons ?? minimalButtons.strip) === minimalButtons.strip;

/** The edge the dock floats on: top unless moved. */
export function dockSide() {
  const side = state.dock.side;
  return side && /** @type {string[]} */ (Object.values(DOCK_SIDE)).includes(side) ? side : DOCK_SIDE.top;
}

/** Whether the dock hides to a line when not in use: on unless turned off. */
export const dockHides = () => state.dock.hide !== false;

/** @param {Partial<DockState>} change */
function setDock(change) {
  state.dock = { ...state.dock, ...change };
  persist();
  emit(EVENTS.dock);
}

/** The title bar always there, or hidden and how it shows then. @returns {MenuEntry[]} */
function titleBarRows() {
  const { hideTitleBar, toolbarStyle: style = toolbarStyle.default } = state.settings.interface;
  return [
    { label: 'Always shown', picked: !hideTitleBar, action: () => updateSettings(INTERFACE, { hideTitleBar: false }) },
    ...TOOLBAR_STYLE_PICK.options.map(([value, label]) => ({
      label, picked: !!hideTitleBar && style === value, action: () => updateSettings(INTERFACE, { hideTitleBar: true, toolbarStyle: value }),
    })),
  ];
}

/** Minimal's buttons in the strip or in the dock, and the dock's edge and hiding. @returns {MenuEntry[]} */
function minimalRows() {
  const inStrip = buttonsInStrip();
  return [
    { label: 'Buttons in the strip', picked: inStrip, action: () => setSetting(PLACE_SETTING, minimalButtons.strip) },
    { label: 'Buttons in a floating dock', picked: !inStrip, action: () => setSetting(PLACE_SETTING, minimalButtons.dock) },
    SEPARATOR,
    ...EDGES.map(([edge, label]) => ({ label, picked: edge === dockSide(), disabled: inStrip, action: () => setDock({ side: edge }) })),
    SEPARATOR,
    { label: 'Hide when not in use', checked: dockHides(), disabled: inStrip, action: () => setDock({ hide: !dockHides() }) },
  ];
}

/** @param {MenuEntry | null} [pin] pinning the button it's opened on @returns {MenuEntry[]} */
export function toolbarMenu(pin) {
  const minimal = isMinimal();
  /** @type {MenuEntry[]} */
  const first = pin ? [pin, SEPARATOR] : [];
  const quickBar = state.settings.interface.minimalQuickBar !== false;
  return [
    ...first,
    ...LAYOUT_OPTIONS.map(([value, label]) => ({ label, picked: minimal === (value === layout.minimal), action: () => setSetting(LAYOUT_SETTING, value) })),
    SEPARATOR,
    { label: 'Title bar', disabled: minimal, submenu: titleBarRows },
    { label: 'Minimal’s buttons', disabled: !minimal, submenu: minimalRows },
    { label: 'Quick bar in Minimal', checked: quickBar, disabled: !minimal, action: () => setSetting(QUICK_BAR_SETTING, !quickBar) },
  ];
}

/**
 * Opens it where a right-click was; what holds the buttons, hearing the same click after them, leaves it at that.
 * @param {MouseEvent} e
 * @param {MenuEntry | null} [pin]
 */
export function openToolbarMenu(e, pin) {
  if (e.defaultPrevented) return;
  e.preventDefault();
  showMenu(toolbarMenu(pin), { x: e.clientX, y: e.clientY });
}
