// @ts-check
// The view picker in the agent's message line (js/compactcomposer.js): a chip with the view that shows, whose menu picks
// the Termilly view's amount, the agent's own screen, or the style the Termilly view is drawn in.

import { ICONS } from './ui.js';
import { SEPARATOR } from './popups.js';
import { VIEWS, TERMILLY_VIEW } from './agentview.js';
import { SETTING_VALUES } from './constants.js';
import { STYLES } from './settings/agentstyles.js';

export { VIEW_CHIP } from './compactcomposer.js';
/** The menu's last entry, which opens the styles. */
const STYLE_LABEL = 'Style';

/**
 * The chip's icon and name for the view that shows, and an arrow: its menu opens upwards.
 * @param {string} view one of SETTING_VALUES.agentView
 */
export function viewChipHtml(view) {
  const shown = VIEWS.find(v => v.view === view) ?? VIEWS[0];
  return `${shown.icon}<span class="cv-view-name">${shown.label}</span><span class="cv-view-caret">${ICONS.caret}</span>`;
}

/**
 * The menu's entries: the Termilly view's amounts, the agent's own screen, then the styles in a submenu. The ones on
 * are picked.
 * @param {{ shown: string, style: string, onView: (view: string) => void, onStyle: (style: string) => void }} now
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function viewMenuItems({ shown, style, onView, onStyle }) {
  const views = VIEWS.map(v => ({ label: v.label, icon: v.icon, title: v.title, picked: v.view === shown, pickHint: ICONS.tick, action: () => onView(v.view) }));
  const styles = () => STYLES.map(s => ({ label: s.label, picked: s.style === style, pickHint: ICONS.tick, action: () => onStyle(s.style) }));
  return [{ label: TERMILLY_VIEW, heading: true }, ...views.slice(0, -1), SEPARATOR, ...views.slice(-1), SEPARATOR,
    { label: STYLE_LABEL, title: 'How the Termilly view is drawn, in every terminal', submenu: styles }];
}

/**
 * Whether the title bar's view button shows: where an agent runs, while the message line's chip isn't there to pick
 * with (the agent's own screen shows, or its rows do under the view: the drawer).
 * @param {{ agent: boolean, shown: string, drawer: boolean }} now
 */
export const titleButtonShows = ({ agent, shown, drawer }) => agent && (shown === SETTING_VALUES.agentView.full || drawer);
