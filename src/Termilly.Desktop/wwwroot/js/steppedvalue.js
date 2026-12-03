// @ts-check
// The value a number box with minus and plus buttons (settings/controls.js stepper) moves to: a step up or down, or
// what was typed, kept inside its range. A step lands on a whole number of steps, so 95 goes up to 100, not 105.
// It imports nothing, so the tests load it alone.

/** @typedef {{ min: number, max: number, step: number }} StepRange */

/**
 * @param {number} value
 * @param {StepRange} range
 */
const inside = (value, { min, max }) => Math.min(max, Math.max(min, value));

/**
 * The value a step up (by 1) or down (by -1) moves to.
 * @param {number} value
 * @param {number} by
 * @param {StepRange} range
 */
export function stepped(value, by, range) {
  const steps = by > 0 ? Math.floor(value / range.step) + 1 : Math.ceil(value / range.step) - 1;
  return inside(steps * range.step, range);
}

/**
 * What was typed, rounded and kept in range; text that isn't a number keeps the value it had.
 * @param {string} text
 * @param {number} value
 * @param {StepRange} range
 */
export function typed(text, value, range) {
  const number = Number(text.trim());
  return text.trim() === '' || !Number.isFinite(number) ? value : inside(Math.round(number), range);
}
