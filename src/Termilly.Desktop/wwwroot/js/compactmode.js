// @ts-check
// The permission mode button beside the Chat view's box (js/compactcomposer.js), for Claude Code: it shows the
// mode Claude's status line names, and its menu switches it by pressing Shift+Tab for the user until Claude shows the
// picked one (js/compactmoderules.js). Other agents have no such round of modes: no button for them.

import { ICONS } from './ui.js';
import { find } from './dom.js';
import { showMenu, SIDE } from './popups.js';
import { showToast } from './toasts.js';
import { runningAgent } from './store.js';
import { agentKind } from './agentkinds.js';
import { screenRows } from './compactdrawer.js';
import { INPUT, MODE_BUTTON } from './compactcomposer.js';
import { BACK_TAB, MODES, modeOnScreen, reachMode } from './compactmoderules.js';

/** The menu's class: its last row, Full access, is in the warning colour (css/statusbar.css). */
const MODE_MENU = 'cv-mode-menu';
/** The picked row's mark, at its end; its icon stays. */
const NOW = '•';
/** How often the screen is read for the mode after a press, and how long before giving up, in ms. */
const LOOK = Object.freeze({ everyMs: 40, forMs: 1200 });

/** @param {Tab} tab */
const modeOf = tab => modeOnScreen(screenRows(/** @type {TabView} */ (tab.view).term));

/**
 * Shows the button for Claude Code, with the mode it's in.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 */
export function showMode(tab, el) {
  const button = find(el, MODE_BUTTON);
  const agent = runningAgent(tab);
  button.hidden = !agent || !agentKind(agent).permissionModes || !!tab.exited;
  if (button.hidden) return;
  const id = modeOf(tab);
  const mode = MODES.find(m => m.id === id) ?? MODES[0];
  if (button.dataset.mode === mode.id) return;
  button.dataset.mode = mode.id;
  button.title = `Permissions: ${mode.label}`;
  button.innerHTML = ICONS[mode.icon];
}

/**
 * Resolves once the screen shows another mode than `from`; false when it never does.
 * @param {Tab} tab
 * @param {string} from
 * @returns {Promise<boolean>}
 */
function changed(tab, from) {
  const until = Date.now() + LOOK.forMs;
  return new Promise(resolve => {
    const look = () => {
      if (modeOf(tab) !== from) resolve(true);
      else if (Date.now() > until) resolve(false);
      else setTimeout(look, LOOK.everyMs);
    };
    look();
  });
}

/**
 * Wires the button of a view.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {(data: string) => void} passKey types a key into the agent
 */
export function wireMode(tab, el, passKey) {
  const button = find(el, MODE_BUTTON);
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  let switching = false;
  const pick = async (/** @type {typeof MODES[number]} */ mode) => {
    if (switching) return;
    switching = true;
    const reached = await reachMode({ wanted: mode.id, read: () => modeOf(tab), press: () => passKey(BACK_TAB), changed: from => changed(tab, from) });
    switching = false;
    showMode(tab, el);
    if (!reached) showToast({ text: `Claude doesn’t offer ${mode.label} in this session` }, el.ownerDocument);
    input.focus();
  };
  button.addEventListener('click', () => {
    showMode(tab, el);
    // While Claude waits on a question, Shift+Tab answers it (it approves a plan): no switching then.
    const waits = input.readOnly;
    const rows = MODES.map(mode => ({ label: mode.label, icon: ICONS[mode.icon], picked: mode.id === button.dataset.mode, pickHint: NOW, disabled: waits, action: () => pick(mode) }));
    showMenu(rows, button, { side: SIDE.above, className: MODE_MENU });
  });
}
