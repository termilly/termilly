// @ts-check
// The numbers in the yellow Needs you, green Done and red Errors circles (css/teams.css), centred on their
// digits' ink rather than on the font's box.
// Up and down: a number centred by its line box sits off by the font's ascent and descent, so the line height that
// puts the digits (lining figures: one cap high, on the baseline) in the middle is found by letting the engine lay out
// a hidden circle: its own rounding of the baseline is then the one the circles get.
// Across: a digit's ink sits off-centre in its advance (a "1" leans left), so each circle shifts by half the difference
// between its first digit's left side bearing and its last digit's right one, read from a canvas per font.

import { CANVAS_2D } from './dom.js';

/** The root attribute that switches the circles to the found line height, and the variable that carries it. */
export const COUNT_CENTRE_ATTR = 'data-count-centre';
export const COUNT_CENTRE_MEASURED = 'measured';
export const COUNT_LINE_VAR = '--count-line';
/** Per digit, on the root: its left and right side bearings in px (the variable's name ends in the digit). */
export const COUNT_LEFT_VAR = '--count-lsb-';
export const COUNT_RIGHT_VAR = '--count-rsb-';
/** Per circle: how far its digits' ink sits right of the middle (css/teams.css pads it back). */
export const COUNT_SHIFT_VAR = '--count-shift';
/** The circles' height in px (css/teams.css .tm-need, .tm-done, .tm-error). */
export const COUNT_CIRCLE_PX = 16;
/** The kinds of circle: what needs the user, in yellow, what's done, in green, and errors, in red. */
export const COUNT_KIND = Object.freeze({ needs: 'tm-need', done: 'tm-done', errors: 'tm-error' });

const DIGITS = '0123456789';
const CAP_UNIT = '1cap';
/** The capital a canvas measures for the cap height, and how large a canvas draws text to measure it precisely. */
const CAPITAL = 'H';
const CANVAS_FONT_PX = 100;
/** Line heights tried either side of the worked-out one, a quarter pixel apart: the engines snap the baseline. */
const TRY_STEP_PX = 0.25;
const TRY_STEPS = 6;

/**
 * A count circle: `count` in a circle of `kind`, its ink centred across by the measured bearings (none until measured).
 * @param {string} kind a COUNT_KIND @param {number | string} count @param {string} [title] plain text, no markup
 */
export function countCircleHtml(kind, count, title = '') {
  const text = String(count);
  return `<span class="${kind}" style="${COUNT_SHIFT_VAR}: ${countShift(text)}"${title ? ` title="${title}"` : ''}>${text}</span>`;
}

/**
 * How far a circle's ink leans right of its middle: half its first character's left bearing less its last one's right
 * one. Only digits are measured; another character (the + of "9+") counts as having none.
 * @param {string} text what the circle says
 */
export function countShift(text) {
  const bearing = (/** @type {string} */ name, /** @type {string | undefined} */ char) => (char && DIGITS.includes(char) ? `var(${name}${char}, 0px)` : '0px');
  return `calc((${bearing(COUNT_LEFT_VAR, text[0])} - ${bearing(COUNT_RIGHT_VAR, text.at(-1))}) / 2)`;
}

/**
 * Writes a count into a circle that is already on the page (a title bar button's), centred as countCircleHtml's.
 * @param {HTMLElement} circle @param {number | string} count
 */
export function setCountCircle(circle, count) {
  circle.textContent = String(count);
  circle.style.setProperty(COUNT_SHIFT_VAR, countShift(String(count)));
}

/**
 * The line height that would put digits `capHeight` high in the middle of the circle, for an engine whose baseline
 * sits `baselineAtCircle` px down a circle-high line box; each px more of line height moves the baseline half a px.
 * @param {number} capHeight @param {number} baselineAtCircle @param {number} [circle]
 */
export function countLineHeight(capHeight, baselineAtCircle, circle = COUNT_CIRCLE_PX) {
  return circle + 2 * (targetBaseline(capHeight, circle) - baselineAtCircle);
}

/** Where the baseline goes for digits `capHeight` high to sit in the middle. @param {number} capHeight @param {number} [circle] */
export const targetBaseline = (capHeight, circle = COUNT_CIRCLE_PX) => (circle + capHeight) / 2;

/**
 * Of `tries`, the line height whose baseline (as `baselineFor` lays it out) lands nearest `target`.
 * @param {number[]} tries @param {(line: number) => number} baselineFor @param {number} target
 */
export function nearestLine(tries, baselineFor, target) {
  let best = tries[0], bestMiss = Infinity;
  for (const line of tries) {
    const miss = Math.abs(baselineFor(line) - target);
    if (miss < bestMiss) { best = line; bestMiss = miss; }
  }
  return best;
}

/**
 * Reads the cap height of the circles' font, px. The cap unit gives the engine's own figure; where it's missing
 * (older WebKitGTK) a canvas measures a capital: lining digits stand as tall as capitals, and a capital is the same
 * whether or not the engine passes the page's lining-figure setting to canvas text.
 * @typedef {(doc: Document, circle: HTMLElement) => number | null} CapMeasure
 */

/** @type {CapMeasure} */
export function capByUnit(doc, circle) {
  const cap = doc.createElement('i');
  cap.style.cssText = `display:inline-block;width:0;height:${CAP_UNIT};`;
  circle.append(cap);
  const height = cap.getBoundingClientRect().height;
  cap.remove();
  return height;
}

/**
 * Measures text with `measure` on a canvas drawing in `circle`'s font at CANVAS_FONT_PX, scaled back to its real size.
 * The canvas sits inside the circle for that while: there it takes the page's font features too (the lining figures
 * base.css asks for, which Corbel doesn't draw by default), where the engine passes them to canvas text.
 * @template T @param {Document} doc @param {HTMLElement} circle
 * @param {(context: CanvasRenderingContext2D, scale: number) => T} measure @returns {T | null} null without canvas text
 */
function measureOnCanvas(doc, circle, measure) {
  const canvas = doc.createElement('canvas');
  canvas.style.cssText = 'position:absolute;width:0;height:0;';
  circle.append(canvas);
  try {
    const style = doc.defaultView?.getComputedStyle(canvas);
    const context = canvas.getContext(CANVAS_2D);
    if (!style || !context) return null;
    context.font = `${style.fontStyle} ${style.fontWeight} ${CANVAS_FONT_PX}px ${style.fontFamily}`;
    return measure(context, parseFloat(style.fontSize) / CANVAS_FONT_PX);
  } finally {
    canvas.remove();
  }
}

/** @type {CapMeasure} */
export function capByCanvas(doc, circle) {
  return measureOnCanvas(doc, circle, (context, scale) => context.measureText(CAPITAL).actualBoundingBoxAscent * scale);
}

/** How this engine's cap height is read. @param {Document} doc @returns {CapMeasure} */
export const capMeasureFor = doc => (doc.defaultView?.CSS?.supports('height', CAP_UNIT) ? capByUnit : capByCanvas);

/**
 * Each digit's side bearings in `circle`'s font, px: the room between its ink and its advance on the left and right.
 * @param {Document} doc @param {HTMLElement} circle @returns {{ left: number, right: number }[] | null}
 */
export function digitBearings(doc, circle) {
  return measureOnCanvas(doc, circle, (context, scale) => [...DIGITS].map(digit => {
    const m = context.measureText(digit);
    return { left: m.actualBoundingBoxLeft * -scale, right: (m.width - m.actualBoundingBoxRight) * scale };
  }));
}

/** A hidden circle in `doc`, laid out like the real ones, with a mark on its baseline. @param {Document} doc */
function makeProbe(doc) {
  const circle = doc.createElement('span');
  circle.className = COUNT_KIND.needs;
  circle.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;display:inline-block;box-sizing:border-box;padding:0;';
  const mark = doc.createElement('i');
  mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
  circle.append('0', mark);
  doc.body.append(circle);
  return {
    circle,
    /** @param {number} line */
    baselineAt(line) {
      circle.style.lineHeight = `${line}px`;
      return mark.getBoundingClientRect().bottom - circle.getBoundingClientRect().top;
    },
  };
}

/**
 * The line height that centres digits `capHeight` high in `probe`'s circle, as the engine snaps its baseline.
 * @param {ReturnType<typeof makeProbe>} probe @param {number} capHeight
 */
function findLine(probe, capHeight) {
  const first = countLineHeight(capHeight, probe.baselineAt(COUNT_CIRCLE_PX));
  const tries = Array.from({ length: 2 * TRY_STEPS + 1 }, (_, i) => first + (i - TRY_STEPS) * TRY_STEP_PX);
  return nearestLine(tries, line => probe.baselineAt(line), targetBaseline(capHeight));
}

/**
 * Centres the circles' digits in `doc`: up and down by the line height, across by the digits' bearings. When the cap
 * height can't be read the circles keep the grid's centring.
 * @param {Document} doc @param {CapMeasure} [measureCap]
 */
export function applyCountCentre(doc, measureCap = capMeasureFor(doc)) {
  if (!doc.body) return;
  const root = doc.documentElement;
  const probe = makeProbe(doc);
  try {
    const capHeight = measureCap(doc, probe.circle);
    const bearings = digitBearings(doc, probe.circle);
    for (const [digit, sides] of (bearings ?? []).entries()) {
      root.style.setProperty(`${COUNT_LEFT_VAR}${digit}`, `${sides.left}px`);
      root.style.setProperty(`${COUNT_RIGHT_VAR}${digit}`, `${sides.right}px`);
    }
    if (!capHeight) { root.removeAttribute(COUNT_CENTRE_ATTR); root.style.removeProperty(COUNT_LINE_VAR); return; }
    root.style.setProperty(COUNT_LINE_VAR, `${findLine(probe, capHeight)}px`);
    root.setAttribute(COUNT_CENTRE_ATTR, COUNT_CENTRE_MEASURED);
  } finally {
    probe.circle.remove();
  }
}

/** Centres the circles now and again whenever a font finishes loading (the app font may arrive after the page). @param {Document} doc */
export function watchCountCircles(doc) {
  applyCountCentre(doc);
  doc.fonts?.addEventListener('loadingdone', () => applyCountCentre(doc));
}
