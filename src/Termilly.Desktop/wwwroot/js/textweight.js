// @ts-check
// How heavy each font's text is (Settings › Appearance › Text): the terminals', the agents' (the Chat view's) and the
// app's, each on its own. A level moves regular and bold text together by one font weight, so bold still stands out.
// A font without the weight asked for is drawn in the nearest one it has.

import { SETTING_VALUES } from './constants.js';
import { levelText } from './textlevel.js';

export const WEIGHT = SETTING_VALUES.textWeight;
/** A slider step: fonts come in whole weights. */
export const WEIGHT_STEP = 1;
const PER_LEVEL = 100;
const HEAVIEST = 900;
/** The weights at Normal, as base.css has them; a terminal's bold is the font's Bold. */
const NORMAL = Object.freeze({ text: 400, medium: 500, strong: 600, terminalBold: 700 });

/** @param {number} level */
export const weightText = level => levelText(level, { less: 'Lighter', more: 'Bolder' });

/** A level as it's kept (C#: SettingValues.TextWeight.Allowed). @param {number} level */
export const allowedWeight = level => Math.min(WEIGHT.max, Math.max(WEIGHT.min, Math.round(level)));

/** @param {number} normal @param {number} level */
const moved = (normal, level) => Math.min(HEAVIEST, normal + PER_LEVEL * level);

/** The weight of regular text at a level. @param {number} level */
export const textWeight = level => moved(NORMAL.text, level);

/**
 * A terminal's weights at a level. A font with no bold face keeps its bold text as heavy as the rest.
 * @param {number} level
 * @param {boolean} hasBold
 */
export const terminalWeights = (level, hasBold) =>
  ({ fontWeight: textWeight(level), fontWeightBold: hasBold ? moved(NORMAL.terminalBold, level) : textWeight(level) });

/**
 * Sets the app's weights and the Chat view's on the page's root. Detached windows take the root's style from the main
 * window.
 * @param {{ style: Pick<CSSStyleDeclaration, 'setProperty'> }} root
 * @param {{ app: number, agents: number }} levels
 */
export function applyTextWeight(root, { app, agents }) {
  const weights = {
    '--weight-text': textWeight(app), '--weight-medium': moved(NORMAL.medium, app), '--weight-strong': moved(NORMAL.strong, app),
    '--cv-weight-text': textWeight(agents), '--cv-weight-strong': moved(NORMAL.strong, agents),
  };
  for (const [name, weight] of Object.entries(weights)) root.style.setProperty(name, String(weight));
}
