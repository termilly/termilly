// @ts-check
// The view picker's menu, opened from the terminal's title bar (js/header.js) in every view: it picks the view
// (Termilly or Native), how much Termilly shows, and the style it is drawn in.

import { ICONS } from './ui.js';
import { SEPARATOR } from './popups.js';
import { TERMILLY_VIEW, NATIVE, AMOUNTS } from './agentview.js';
import { SETTING_VALUES } from './constants.js';
import { STYLES, stylePicture } from './settings/agentstyles.js';

/** The menu's headings, over the view and over the amounts. */
const HEADING = Object.freeze({ view: 'View', show: 'Show' });
/** The menu's last entry, which opens the styles, before the style in use. */
const STYLE_LABEL = 'Style';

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
