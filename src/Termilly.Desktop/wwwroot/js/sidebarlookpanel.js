// @ts-check
// The Workspaces bar's sliders button and its panel (research/mockups/workspace-bar-menu, C): New workspace on top,
// then every setting that changes how the sidebar looks, with Settings' own switches and pictures. A change shows in
// the sidebar at once and the panel stays open; a click elsewhere, Escape or the button again closes it.

import { on, getSetting, emit, EVENTS } from './store.js';
import { setSetting } from './preferences.js';
import { openPopover, closePopover, isOpen, SIDE } from './popups.js';
import { syncBound, boundClick } from './settings/bound.js';
import { LOOK_SWITCH, LOOK_PICK, AGENT_LINE_LABEL, AGENT_LINE_SETTING } from './settings/sidebarlook.js';
import { toggle } from './settings/controls.js';
import { SECTION } from './settings/page.js';
import { SETTING_VALUES, MENU_COMMAND } from './constants.js';
import { keyHint } from './keymap.js';
import { openNewWorkspace } from './newworkspace.js';
import { ICONS } from './ui.js';
import { targetOf } from './dom.js';

const { agentLine } = SETTING_VALUES;

/** Three sliders, in whole pixels for 13px, as the bar's other buttons. */
export const LOOK_ICON = '<svg viewBox="0 0 13 13"><path fill="currentColor" stroke="none" d="M1 3h11v1H1zM1 6h11v1H1zM1 9h11v1H1zM3 2h2v3H3zM8 5h2v3H8zM5 8h2v3H5z"/></svg>';

/** The panel's buttons that aren't bound to a setting. */
const NEW_WORKSPACE = 'data-look-new';
const ALL_SETTINGS = 'data-look-all';
/** Agent activity line's switch: its setting is 'on' or 'off', not true or false, so bound.js can't show it. */
const LINE_SWITCH = 'data-look-line';

/** @param {string} label @param {string} control */
const row = (label, control) => `<div class="look-row"><span>${label}</span>${control}</div>`;

/** @param {{ label: string, control: () => string }} pick */
const pickGroup = ({ label, control }) => `<div class="look-group"><div class="look-label">${label}</div>${control()}</div>`;

/** @param {readonly string[]} entry [setting, name] */
const switchRow = ([key, label]) => row(label, toggle(key));
/** One workspace at a time first, as it changes the most; then the Agent activity line, then the rest. */
const [FIRST_SWITCH, ...OTHER_SWITCHES] = Object.values(LOOK_SWITCH);

/** Drawn on each opening: New workspace's keys may have changed since. */
const panelHtml = () => `<button class="btn primary look-new" ${NEW_WORKSPACE}>${ICONS.plus}New workspace${keyHint(MENU_COMMAND.newWorkspace)}</button>`
  + switchRow(FIRST_SWITCH)
  + row(AGENT_LINE_LABEL, `<button class="switch" role="switch" ${LINE_SWITCH} aria-label="${AGENT_LINE_LABEL}"><span></span></button>`)
  + OTHER_SWITCHES.map(switchRow).join('')
  + Object.values(LOOK_PICK).map(pickGroup).join('')
  + `<button class="look-all" ${ALL_SETTINGS}>All layout settings</button>`;

/** Made on its first opening. @type {HTMLElement | null} */
let panel = null;

/** @param {HTMLElement} el */
function sync(el) {
  syncBound(el);
  el.querySelector(`[${LINE_SWITCH}]`)?.setAttribute('aria-checked', String(getSetting(AGENT_LINE_SETTING) === agentLine.on));
}

/** @param {HTMLElement} el @param {Element} target */
function click(el, target) {
  if (target.closest(`[${NEW_WORKSPACE}]`)) {
    closePopover(el);
    openNewWorkspace();
  } else if (target.closest(`[${ALL_SETTINGS}]`)) {
    closePopover(el);
    emit(EVENTS.openSettings, SECTION.appearanceLayout);
  } else if (target.closest(`[${LINE_SWITCH}]`)) {
    setSetting(AGENT_LINE_SETTING, getSetting(AGENT_LINE_SETTING) === agentLine.on ? agentLine.off : agentLine.on);
  } else {
    boundClick(target, setSetting);
  }
}

function makePanel() {
  document.body.insertAdjacentHTML('beforeend', '<div class="popover sidebar-look" role="dialog" aria-label="How the list looks" hidden></div>');
  const el = /** @type {HTMLElement} */ (document.body.lastElementChild);
  el.addEventListener('click', e => click(el, targetOf(e)));
  return el;
}

/**
 * Opens the panel under its button; open already, it closes.
 * @param {HTMLElement} button
 */
export function toggleSidebarLook(button) {
  panel ??= makePanel();
  if (closePopover(panel)) return;
  panel.innerHTML = panelHtml();
  sync(panel);
  openPopover(panel, button, { side: SIDE.below });
}

on(EVENTS.settings, () => { if (panel && isOpen(panel)) sync(panel); });
