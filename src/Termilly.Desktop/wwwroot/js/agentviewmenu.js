// @ts-check
// The view picker in the agent's message line (js/compactcomposer.js): a chip with the view that shows, whose menu picks
// the view (Termilly or Native), how much Termilly shows, and the style it is drawn in.

import { ICONS } from './ui.js';
import { SEPARATOR } from './popups.js';
import { VIEWS, TERMILLY_VIEW, NATIVE, AMOUNTS } from './agentview.js';
import { SETTING_VALUES } from './constants.js';
import { STYLES, stylePicture } from './settings/agentstyles.js';

export { VIEW_CHIP } from './compactcomposer.js';
/** The menu's headings, over the view and over the amounts. */
const HEADING = Object.freeze({ view: 'View', show: 'Show' });
/** The menu's last entry, which opens the styles, before the style in use. */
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
 * The menu's entries: the view, Termilly or Native; how much Termilly shows (greyed on Native, with the amount it comes
 * back in); then, while Termilly shows, its styles in a submenu, each with its picture. The ones on are picked.
 * @param {{ shown: string, amount: string, style: string, onView: (view: string) => void, onStyle: (style: string) => void }} now
 *   shown: the view on; amount: the amount Termilly shows, or comes back in
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function viewMenuItems({ shown, amount, style, onView, onStyle }) {
  const native = shown === SETTING_VALUES.agentView.full;
  const choice = (/** @type {{ label: string, icon: string, title: string }} */ v, /** @type {boolean} */ picked, /** @type {string} */ view) => ({ label: v.label, icon: v.icon, title: v.title, picked, pickHint: ICONS.tick, action: () => onView(view) });
  const amounts = AMOUNTS.map(v => ({ ...choice(v, v.view === amount, v.view), disabled: native }));
  const styles = () => STYLES.map(s => ({ label: s.label, icon: stylePicture(s.picture), picked: s.style === style, pickHint: ICONS.tick, action: () => onStyle(s.style) }));
  const now = STYLES.find(s => s.style === style);
  /** @type {import('./popups.js').MenuEntry} */
  const styleRow = { label: now ? `${STYLE_LABEL}: ${now.label}` : STYLE_LABEL, title: 'How the Termilly view is drawn, in every terminal', submenu: styles };
  /** @type {import('./popups.js').MenuEntry[]} */
  const styleRows = native ? [] : [SEPARATOR, styleRow];
  return [{ label: HEADING.view, heading: true }, choice(TERMILLY_VIEW, !native, amount), choice(NATIVE, native, NATIVE.view), SEPARATOR,
    { label: HEADING.show, heading: true }, ...amounts, ...styleRows];
}

/**
 * Whether the title bar's view button shows: where an agent runs, while the message line's chip isn't there to pick
 * with (the agent's own screen shows, or its rows do under the view: the drawer).
 * @param {{ agent: boolean, shown: string, drawer: boolean }} now
 */
export const titleButtonShows = ({ agent, shown, drawer }) => agent && (shown === SETTING_VALUES.agentView.full || drawer);
