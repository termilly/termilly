// @ts-check
// How bright each font's text is (Settings › Appearance › Text): the terminals', the agents' (the Chat view's) and the
// app's, each on its own. A step mixes the theme's text colours 15% toward the background (dimmer) or toward white on a
// dark theme and black on a light one (brighter), so brighter always stands out more. Its slider moves in tenths of a step.

import { SETTING_VALUES } from './constants.js';
import { blendAny, solidOf } from './colour.js';

export const BRIGHTNESS = SETTING_VALUES.textBrightness;
const SHARE_PER_STEP = 15;
/** Normal is one step dimmer than the theme's own colours: the themes' text read too bright. */
const NORMAL_STEP = -1;
/** macOS draws small text softer than Windows on a 1x screen: its text one step brighter (the theme's own colours at Normal). */
export const MAC_TEXT_STEP = 1;
/** The steps from the theme's own colours that a chosen level shows. @param {number} level */
const stepsOf = level => Math.round((level + NORMAL_STEP) * BRIGHTNESS.stepsPerLevel) / BRIGHTNESS.stepsPerLevel;
const PERCENT = 100;
/** A mix's share to a hundredth of a percent, so a level in tenths writes no float noise into the CSS. @param {number} share */
const shareOf = share => Math.round(share * PERCENT) / PERCENT;
/** Pure white and black, not the theme's strongest text, so the top step is visibly brighter on every theme. */
const FULL = Object.freeze({ dark: '#ffffff', light: '#000000' });
/** The app's text colours (base.css, a theme's vars), all in THEME_VARIABLES, so a theme change resets them first. */
export const TEXT_VAR = Object.freeze({ text: '--text', strong: '--text-strong', name: '--text-name', muted: '--muted', faint: '--faint' });
const TEXT_VARIABLES = Object.values(TEXT_VAR);
/**
 * The Chat view's copies ('--text' → '--cv-text'), which statusbar.css hands to its text while the root has CHAT_OWN.
 * The view dims toward its own background, so it keeps them even at the app's level: else changing the app's level
 * would change the view's text too.
 */
const CHAT_PREFIX = '--cv-';
const CHAT_OWN = 'chatText';
/** The theme's own colours, before any step ('--text' → '--theme-text'), which a sample in Settings starts from. */
const THEME_PREFIX = '--theme-';
const DIM_TO = Object.freeze({ app: 'var(--bg)', card: 'var(--surface)' });
/** Text only: the background, cursor and selection keep the theme's colours. */
const TERMINAL_TEXT = Object.freeze(['foreground', 'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite']);

/** @param {number} level */
export const brightnessText = level => (level === 0 ? 'Normal' : `${level < 0 ? 'Softer' : 'Stronger'} ${Math.abs(level)}`);

/** The - and + buttons' tooltips, wherever a brightness is stepped. */
export const BRIGHTNESS_TITLES = Object.freeze({ smaller: 'Softer', larger: 'Stronger' });

/** A slider step, as part of a level. */
export const BRIGHTNESS_STEP = 1 / BRIGHTNESS.stepsPerLevel;

/** A level as it's kept: within the range, to a slider step (C#: SettingValues.TextBrightness.Allowed). @param {number} level */
export const allowedBrightness = level =>
  Math.min(BRIGHTNESS.max, Math.max(BRIGHTNESS.min, Math.round(level * BRIGHTNESS.stepsPerLevel) / BRIGHTNESS.stepsPerLevel));

/** @param {boolean} light */
const fullOf = light => (light ? FULL.light : FULL.dark);

/**
 * A text colour a number of steps dimmer (below 0) or brighter (above), as CSS.
 * @param {string} base the theme's colour
 * @param {number} level
 * @param {string} dimTo the background it fades into
 * @param {string} fullTo where brighter ends
 */
export const brightnessCss = (base, level, dimTo, fullTo) => themeStepsCss(base, stepsOf(level), dimTo, fullTo);

/**
 * As brightnessCss, counted in steps from the theme's own colour.
 * @param {string} base @param {number} level @param {string} dimTo @param {string} fullTo
 */
function themeStepsCss(base, level, dimTo, fullTo) {
  if (!level) return base;
  return level < 0
    ? `color-mix(in oklab, ${base} ${shareOf(PERCENT + SHARE_PER_STEP * level)}%, ${dimTo})`
    : `color-mix(in oklab, ${base} ${shareOf(PERCENT - SHARE_PER_STEP * level)}%, ${fullTo})`;
}

/** Each terminal theme's brighter or dimmer copies, by level and light, so the same one comes back each time. */
const terminalCopies = new WeakMap();

/**
 * A terminal theme with its text colours a number of steps dimmer or brighter. A plugin's colours may be written as
 * #rgb, rgb() or rgba() too; one written by name is left as it is.
 * @param {Record<string, string>} theme
 * @param {number} chosen
 * @param {boolean} light
 */
export function brighterTerminal(theme, chosen, light) {
  const level = stepsOf(chosen);
  if (!level) return theme;
  if (!terminalCopies.has(theme)) terminalCopies.set(theme, new Map());
  const copies = terminalCopies.get(theme);
  const key = `${level}|${light}`;
  if (!copies.has(key)) {
    const toward = level < 0 ? solidOf(theme.background)?.hex : fullOf(light);
    const share = PERCENT - SHARE_PER_STEP * Math.abs(level);
    const moved = toward ? TERMINAL_TEXT.map(name => [name, theme[name] && blendAny(theme[name], toward, share)]).filter(([, value]) => value) : [];
    copies.set(key, { ...theme, ...Object.fromEntries(moved) });
  }
  return copies.get(key);
}

/**
 * Sets the app's text colours and the Chat view's copies of them on the page's root, from the theme's own: the caller
 * has just put the theme's colours back (settings.js), so these never step from an earlier step. Detached windows
 * take the root's style from the main window.
 * @param {{ style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>, dataset: DOMStringMap }} root
 * @param {{ app: number, agents: number, light: boolean }} levels
 */
export function applyTextBrightness(root, levels) {
  const own = getComputedStyle(/** @type {Element} */ (/** @type {unknown} */ (root)));
  const bases = TEXT_VARIABLES.map(name => /** @type {const} */ ([name, own.getPropertyValue(name).trim()])).filter(([, base]) => base);
  const full = fullOf(levels.light);
  const chatOwn = stepsOf(levels.agents) !== 0 || stepsOf(levels.app) !== 0;
  for (const [name, base] of bases) {
    root.style.setProperty(THEME_PREFIX + name.slice(2), base);
    if (stepsOf(levels.app))root.style.setProperty(name, brightnessCss(base, levels.app, DIM_TO.app, full));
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
