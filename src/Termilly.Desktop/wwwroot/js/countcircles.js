// @ts-check
// Centres the numbers in the yellow Needs you and green Done circles (css/teams.css) on their digits. A number
// centred by its line box sits off by the font's ascent and descent, so the line height that puts the digits (lining
// figures: one cap high, on the baseline) in the middle is found here, in the font the circles use, by letting the
// engine lay out a hidden circle: its own rounding of the baseline is then the one the circles get. The same in every
// engine; text-box trimming would do it in CSS alone, but older WebKitGTK lacks it.

/** The root attribute that switches the circles to the found line height, and the variable that carries it. */
export const COUNT_CENTRE_ATTR = 'data-count-centre';
export const COUNT_CENTRE_MEASURED = 'measured';
export const COUNT_LINE_VAR = '--count-line';
/** The circles' height in px (css/teams.css .tm-need, .tm-done). */
export const COUNT_CIRCLE_PX = 16;

const COUNT_CLASS = 'tm-need';
const CAP_UNIT = '1cap';
/** Line heights tried either side of the worked-out one, a quarter pixel apart: the engines snap the baseline. */
const TRY_STEP_PX = 0.25;
const TRY_STEPS = 6;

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
 * A hidden circle in `doc`, laid out like the real ones, that reports its cap height and where its baseline falls.
 * @param {Document} doc
 */
function makeProbe(doc) {
  const circle = doc.createElement('span');
  circle.className = COUNT_CLASS;
  circle.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;display:inline-block;box-sizing:border-box;padding:0;';
  const cap = doc.createElement('i');
  cap.style.cssText = `display:inline-block;width:0;height:${CAP_UNIT};vertical-align:baseline;`;
  circle.append('0', cap);
  doc.body.append(circle);
  return {
    capHeight: () => cap.getBoundingClientRect().height,
    /** @param {number} line */
    baselineAt(line) {
      circle.style.lineHeight = `${line}px`;
      return cap.getBoundingClientRect().bottom - circle.getBoundingClientRect().top;
    },
    remove: () => circle.remove(),
  };
}

/** The line height that centres the circles' digits in `doc`, or null where the engine has no cap unit. @param {Document} doc */
export function findCountLine(doc) {
  if (!doc.defaultView?.CSS?.supports('height', CAP_UNIT)) return null;
  const probe = makeProbe(doc);
  try {
    const capHeight = probe.capHeight();
    const first = countLineHeight(capHeight, probe.baselineAt(COUNT_CIRCLE_PX));
    const tries = Array.from({ length: 2 * TRY_STEPS + 1 }, (_, i) => first + (i - TRY_STEPS) * TRY_STEP_PX);
    return nearestLine(tries, line => probe.baselineAt(line), targetBaseline(capHeight));
  } finally {
    probe.remove();
  }
}

/** Switches the circles in `doc` to the line height that centres their digits (or back to the grid's centring). @param {Document} doc */
export function applyCountCentre(doc) {
  if (!doc.body) return;
  const line = findCountLine(doc);
  const root = doc.documentElement;
  if (line === null) { root.removeAttribute(COUNT_CENTRE_ATTR); root.style.removeProperty(COUNT_LINE_VAR); return; }
  root.style.setProperty(COUNT_LINE_VAR, `${line}px`);
  root.setAttribute(COUNT_CENTRE_ATTR, COUNT_CENTRE_MEASURED);
}

/** Centres the circles now and again whenever a font finishes loading (the app font may arrive after the page). @param {Document} doc */
export function watchCountCircles(doc) {
  applyCountCentre(doc);
  doc.fonts?.addEventListener('loadingdone', () => applyCountCentre(doc));
}
