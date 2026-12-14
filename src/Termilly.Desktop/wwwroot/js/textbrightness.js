// @ts-check
// How bright each font's text is (Settings › Appearance › Text): the terminals', the agents' (the Chat view's) and the
// app's, each on its own. A step mixes the theme's text colours 15% toward the background (dimmer) or toward white on a
// dark theme and black on a light one (brighter), so brighter always stands out more.

import { SETTING_VALUES } from './constants.js';
import { blend } from './colour.js';

export const BRIGHTNESS = SETTING_VALUES.textBrightness;
/** How far one step moves a colour, in percent. */
const SHARE_PER_STEP = 15;
const PERCENT = 100;
/** Where brighter goes: full white on a dark theme, black on a light one. */
const FULL = Object.freeze({ dark: '#ffffff', light: '#000000' });
/** The app's text colours (base.css, a theme's vars). The Chat view gets its own copy of each (CHAT_PREFIX). */
export const TEXT_VARIABLES = Object.freeze(['--text', '--text-strong', '--text-name', '--muted', '--faint']);
/** The Chat view's copies, which statusbar.css hands to its text while the root has CHAT_OWN: '--text' → '--cv-text'. */
const CHAT_PREFIX = '--cv-';
/** The root's mark that the Chat view's text is brighter or dimmer than the app's (data-chat-text). */
const CHAT_OWN = 'chatText';
/** The theme's own colours, kept on the root as they are before any step: '--text' → '--theme-text'. */
const THEME_PREFIX = '--theme-';
/** What the app's text dims toward, and the Chat view's and a sample's (the background they sit on). */
const DIM_TO = Object.freeze({ app: 'var(--bg)', card: 'var(--surface)' });
/** The terminal colours that are text: its foreground and the 16 ANSI colours, not its background, cursor or selection. */
const TERMINAL_TEXT = Object.freeze(['foreground', 'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite']);
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

/** @param {number} level */
export const brightnessText = level => (level === 0 ? 'Normal' : `${level < 0 ? 'Dimmer' : 'Brighter'} ${Math.abs(level)}`);

/** @param {number} level */
export const allowedBrightness = level => Math.min(BRIGHTNESS.max, Math.max(BRIGHTNESS.min, Math.round(level)));

/** @param {boolean} light */
const fullOf = light => (light ? FULL.light : FULL.dark);

/**
 * A text colour a number of steps dimmer (below 0) or brighter (above), as CSS.
 * @param {string} base the theme's colour
 * @param {number} level
 * @param {string} dimTo the background it fades into
 * @param {string} fullTo where brighter ends
 */
export function brightnessCss(base, level, dimTo, fullTo) {
  if (!level) return base;
  return level < 0
    ? `color-mix(in oklab, ${base} ${PERCENT + SHARE_PER_STEP * level}%, ${dimTo})`
    : `color-mix(in oklab, ${base} ${PERCENT - SHARE_PER_STEP * level}%, ${fullTo})`;
}

/** Each terminal theme's brighter or dimmer copies, by level and light, so the same one comes back each time. */
const terminalCopies = new WeakMap();

/**
 * A terminal theme with its text colours a number of steps dimmer or brighter. The terminals need plain #rrggbb; a
 * colour written another way is left as it is.
 * @param {Record<string, string>} theme
 * @param {number} level
 * @param {boolean} light
 */
export function brighterTerminal(theme, level, light) {
  if (!level) return theme;
  if (!terminalCopies.has(theme)) terminalCopies.set(theme, new Map());
  const copies = terminalCopies.get(theme);
  const key = `${level}|${light}`;
  if (!copies.has(key)) {
    const toward = level < 0 ? theme.background : fullOf(light);
    const share = PERCENT - SHARE_PER_STEP * Math.abs(level);
    const moved = TERMINAL_TEXT.filter(name => HEX_COLOUR.test(theme[name] ?? '') && HEX_COLOUR.test(toward ?? ''))
      .map(name => [name, blend(theme[name], toward, share)]);
    copies.set(key, { ...theme, ...Object.fromEntries(moved) });
  }
  return copies.get(key);
}

/**
 * Sets the app's text colours and, when the agents' level is another, the Chat view's copies of them on the page's
 * root, from the theme's own (its vars, else base.css's). Detached windows take the root's style from the main window.
 * @param {HTMLElement} root
 * @param {Record<string, string>} themeVars
 * @param {{ app: number, agents: number, light: boolean }} levels
 */
export function applyTextBrightness(root, themeVars, levels) {
  for (const name of TEXT_VARIABLES) {
    if (themeVars[name]) root.style.setProperty(name, themeVars[name]);
    else root.style.removeProperty(name);
  }
  const own = getComputedStyle(root);
  const bases = TEXT_VARIABLES.map(name => /** @type {const} */ ([name, own.getPropertyValue(name).trim()])).filter(([, base]) => base);
  const full = fullOf(levels.light);
  const chatOwn = levels.agents !== levels.app;
  for (const [name, base] of bases) {
    root.style.setProperty(THEME_PREFIX + name.slice(2), base);
    if (levels.app) root.style.setProperty(name, brightnessCss(base, levels.app, DIM_TO.app, full));
    const copy = CHAT_PREFIX + name.slice(2);
    if (chatOwn) root.style.setProperty(copy, brightnessCss(base, levels.agents, DIM_TO.card, full));
    else root.style.removeProperty(copy);
  }
  if (chatOwn && bases.length === TEXT_VARIABLES.length) root.dataset[CHAT_OWN] = '';
  else delete root.dataset[CHAT_OWN];
}

/**
 * The text colours a number of steps from the theme's own, for an element to set on itself (a sample in Settings).
 * @param {number} level
 * @param {boolean} light
 * @returns {[string, string][]}
 */
export const textVariables = (level, light) =>
  TEXT_VARIABLES.map(name => [name, brightnessCss(`var(${THEME_PREFIX}${name.slice(2)})`, level, DIM_TO.card, fullOf(light))]);
