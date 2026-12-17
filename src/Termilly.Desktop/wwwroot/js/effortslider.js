// @ts-check
// The model picker's effort slider (js/modelpicker.js): a stop for each level the agent has, its ends and the current
// level named under it, the current one on top too. Pressed on the rail, it shows the nearest level while the pointer
// moves and picks it when let go; the arrow keys step.

import { escapeHtml } from './ui.js';
import { effortLabel } from './agentmodels.js';

/** The slider's parts. */
export const EFFORT_SLIDER = '.effort-slider';

/** A menu's footer for the slider: not one of the menu's items, as the slider inside says what it is. */
export function effortFooterBox() {
  const footer = document.createElement('div');
  footer.className = 'menu-footer';
  footer.setAttribute('role', 'presentation');
  return footer;
}
const RAIL = '.effort-track';
const VALUE = '.effort-value';
const LABELS = '.effort-labels';
const DISABLED_ATTR = 'aria-disabled';

/** The keys that step the level, and which way. @type {Readonly<Record<string, number>>} */
const STEP_KEYS = Object.freeze({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 });

/** @param {number} i @param {number} count */
const at = (i, count) => `${(i / (count - 1)) * 100}%`;

/**
 * The slider's markup.
 * @param {{ levels: readonly string[], current: string | null, disabled: boolean, title?: string, of?: string }} options the agent's
 *   levels least first, the one it runs at (null before it says), whether it can be moved now (not while it works), and
 *   of: the model it sets, named where the picker has several agents' models (js/agentpicker.js)
 */
export function effortSliderHtml({ levels, current, disabled, title = '', of = '' }) {
  const now = current ? levels.indexOf(current) : -1;
  return `<div class="effort-slider" role="slider" tabindex="0" aria-label="Effort" aria-valuemin="0" aria-valuemax="${levels.length - 1}"`
    + `${now >= 0 ? ` aria-valuenow="${now}" aria-valuetext="${escapeHtml(named(levels[now]))}"` : ''}`
    + `${disabled ? ` ${DISABLED_ATTR}="true"` : ''}${title ? ` title="${escapeHtml(title)}"` : ''}>`
    + `<div class="effort-top"><b>Effort</b>${of ? `<span class="effort-of">for ${escapeHtml(of)}</span>` : ''}<span class="effort-value">${escapeHtml(current ? named(current) : '')}</span></div>`
    + `<div class="effort-track">${trackHtml(levels, now)}</div>`
    + `<div class="effort-labels">${labelsHtml(levels, now)}</div></div>`;
}

/** What a level is called on the slider. @param {string} level */
const named = level => effortLabel(level) ?? level;

/**
 * The rail's insides: its stops, and the fill and knob up to the level at `now` (none when it's -1).
 * @param {readonly string[]} levels
 * @param {number} now
 */
function trackHtml(levels, now) {
  const stops = levels.map((_, i) => `<span class="effort-stop${now >= 0 && i <= now ? ' on' : ''}" style="left:${at(i, levels.length)}"></span>`).join('');
  return `<span class="effort-rail"></span>${now >= 0 ? `<span class="effort-fill" style="width:${at(now, levels.length)}"></span>` : ''}${stops}`
    + `${now >= 0 ? `<span class="effort-knob" style="left:${at(now, levels.length)}"></span>` : ''}`;
}

/**
 * The names under the rail: its ends, and the level at `now`.
 * @param {readonly string[]} levels
 * @param {number} now
 */
function labelsHtml(levels, now) {
  return levels.map((level, i) => (i === 0 || i === levels.length - 1 || i === now
    ? `<span class="effort-label${i === now ? ' current' : ''}" style="left:${at(i, levels.length)}">${escapeHtml(named(level))}</span>`
    : '')).join('');
}

/**
 * Shows a level on a slider in place, without picking it: while the pointer drags, the slider stays the same element.
 * @param {HTMLElement} slider
 * @param {readonly string[]} levels
 * @param {string | null} level null: none (the agent hasn't said)
 */
function showLevel(slider, levels, level) {
  const now = level ? levels.indexOf(level) : -1;
  /** @type {HTMLElement} */ (slider.querySelector(RAIL)).innerHTML = trackHtml(levels, now);
  /** @type {HTMLElement} */ (slider.querySelector(LABELS)).innerHTML = labelsHtml(levels, now);
  /** @type {HTMLElement} */ (slider.querySelector(VALUE)).textContent = level ? named(level) : '';
  slider.ariaValueNow = now >= 0 ? String(now) : null;
  slider.ariaValueText = level ? named(level) : null;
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
 * Makes a slider (from effortSliderHtml) pick: pressed on its rail it follows the pointer, showing the nearest level,
 * and calls onPick with it when let go; an arrow key calls it at once. Not when it's disabled or the level is the
 * current one.
 * @param {HTMLElement} slider
 * @param {{ levels: readonly string[], current: string | null, onPick: (level: string) => void }} options
 */
export function wireEffortSlider(slider, { levels, current, onPick }) {
  const disabled = () => slider.getAttribute(DISABLED_ATTR) === String(true);
  const pick = (/** @type {string} */ level) => {
    if (!disabled() && level !== current) onPick(level);
  };
  /** The level under the pointer while it's pressed; null when it isn't. @type {string | null} */
  let dragged = null;
  const under = (/** @type {PointerEvent} */ e) => {
    const rail = /** @type {HTMLElement} */ (slider.querySelector(RAIL)).getBoundingClientRect();
    return rail.width > 0 ? effortAt(levels, (e.clientX - rail.left) / rail.width) : null;
  };
  const follow = (/** @type {PointerEvent} */ e) => {
    const level = under(e);
    if (level && level !== dragged) showLevel(slider, levels, dragged = level);
  };
  slider.addEventListener('pointerdown', e => {
    const p = /** @type {PointerEvent} */ (e);
    if (disabled() || p.button !== 0) return;
    slider.setPointerCapture?.(p.pointerId); // the drag goes on when the pointer leaves the slider
    dragged = '';
    follow(p);
  });
  slider.addEventListener('pointermove', e => { if (dragged !== null) follow(/** @type {PointerEvent} */ (e)); });
  slider.addEventListener('pointerup', () => {
    const level = dragged;
    dragged = null;
    if (level) pick(level);
  });
  slider.addEventListener('pointercancel', () => {
    if (dragged === null) return;
    dragged = null;
    showLevel(slider, levels, current); // back to the level it runs at
  });
  slider.addEventListener('keydown', e => {
    const step = STEP_KEYS[/** @type {KeyboardEvent} */ (e).key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation(); // the menu's own arrow keys move between its rows
    pick(stepEffort(levels, current, step));
  });
}
