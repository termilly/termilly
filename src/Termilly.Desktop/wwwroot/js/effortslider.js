// @ts-check
// The model picker's effort slider (js/modelpicker.js): a stop for each level the agent has, its ends and the current
// level named under it, the current one on top too. A click on the rail picks the nearest level; the arrow keys step.

import { escapeHtml } from './ui.js';
import { effortLabel } from './agentmodels.js';

/** The slider's parts. */
export const EFFORT_SLIDER = '.effort-slider';
const RAIL = '.effort-track';
const DISABLED_ATTR = 'aria-disabled';

/** The keys that step the level, and which way. @type {Readonly<Record<string, number>>} */
const STEP_KEYS = Object.freeze({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 });

/** @param {number} i @param {number} count */
const at = (i, count) => `${(i / (count - 1)) * 100}%`;

/**
 * The slider's markup.
 * @param {{ levels: readonly string[], current: string | null, disabled: boolean, title?: string }} options the agent's
 *   levels least first, the one it runs at (null before it says), and whether it can be moved now (not while it works)
 */
export function effortSliderHtml({ levels, current, disabled, title = '' }) {
  const now = current ? levels.indexOf(current) : -1;
  const named = (/** @type {string} */ level) => effortLabel(level) ?? level;
  const stops = levels.map((_, i) => `<span class="effort-stop${now >= 0 && i <= now ? ' on' : ''}" style="left:${at(i, levels.length)}"></span>`).join('');
  const labels = levels.map((level, i) => (i === 0 || i === levels.length - 1 || i === now
    ? `<span class="effort-label${i === now ? ' current' : ''}" style="left:${at(i, levels.length)}">${escapeHtml(named(level))}</span>`
    : '')).join('');
  return `<div class="effort-slider" role="slider" tabindex="0" aria-label="Effort" aria-valuemin="0" aria-valuemax="${levels.length - 1}"`
    + ` aria-valuenow="${Math.max(now, 0)}" aria-valuetext="${escapeHtml(current ? named(current) : '')}"`
    + `${disabled ? ` ${DISABLED_ATTR}="true"` : ''}${title ? ` title="${escapeHtml(title)}"` : ''}>`
    + `<div class="effort-top"><b>Effort</b><span class="effort-value">${escapeHtml(current ? named(current) : '')}</span></div>`
    + `<div class="effort-track"><span class="effort-rail"></span>`
    + `${now >= 0 ? `<span class="effort-fill" style="width:${at(now, levels.length)}"></span>` : ''}${stops}`
    + `${now >= 0 ? `<span class="effort-knob" style="left:${at(now, levels.length)}"></span>` : ''}</div>`
    + `<div class="effort-labels">${labels}</div></div>`;
}

/**
 * The level nearest a point on the rail.
 * @param {readonly string[]} levels
 * @param {number} fraction where on the rail, 0 at its left end and 1 at its right
 */
export const effortAt = (levels, fraction) => levels[Math.round(Math.min(Math.max(fraction, 0), 1) * (levels.length - 1))];

/**
 * The level one step from the current one, held at the ends; with none known, the middle one.
 * @param {readonly string[]} levels
 * @param {string | null} current
 * @param {number} step -1 or 1
 */
export function stepEffort(levels, current, step) {
  const now = current ? levels.indexOf(current) : -1;
  if (now < 0) return levels[Math.floor(levels.length / 2)];
  return levels[Math.min(Math.max(now + step, 0), levels.length - 1)];
}

/**
 * Makes a slider (from effortSliderHtml) pick: a click on its rail or an arrow key calls onPick with the level, unless
 * it's disabled or the level is the current one.
 * @param {HTMLElement} slider
 * @param {{ levels: readonly string[], current: string | null, onPick: (level: string) => void }} options
 */
export function wireEffortSlider(slider, { levels, current, onPick }) {
  const pick = (/** @type {string} */ level) => {
    if (slider.getAttribute(DISABLED_ATTR) !== String(true) && level !== current) onPick(level);
  };
  slider.addEventListener('click', e => {
    const rail = /** @type {HTMLElement} */ (slider.querySelector(RAIL)).getBoundingClientRect();
    if (rail.width > 0) pick(effortAt(levels, (/** @type {MouseEvent} */ (e).clientX - rail.left) / rail.width));
  });
  slider.addEventListener('keydown', e => {
    const step = STEP_KEYS[/** @type {KeyboardEvent} */ (e).key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation(); // the menu's own arrow keys move between its rows
    pick(stepEffort(levels, current, step));
  });
}
