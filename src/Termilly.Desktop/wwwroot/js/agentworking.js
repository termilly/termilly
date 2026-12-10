// @ts-check
// What shows beside "is working" in the Termilly view (js/compact.js): today's pulsing dot, or Termilly's T: mark with
// its colon blinking, or with its top dot going round it (Settings, agents.working). The mark is the app icon's, halved
// onto a 16px grid; each frame is whole pixels, shown in turn with no in-between (css/agentworking.css), so it stays crisp.

import { SETTING_VALUES } from './constants.js';
import { SECOND_MS } from './util.js';

const { agentWorking } = SETTING_VALUES;

/** The mark's grid, in pixels. */
const GRID = 16;
/** How long one round of each animation takes, in seconds. */
const BLINK_SECONDS = 1.4;
const ORBIT_SECONDS = 1.8;

/** A block of pixels, as [x, y] cells. @param {number} x0 @param {number} y0 @param {number} w @param {number} h */
const block = (x0, y0, w, h) => Array.from({ length: w * h }, (_, i) => [x0 + (i % w), y0 + Math.floor(i / w)]);

const T = [...block(3, 4, 6, 2), ...block(5, 6, 2, 6)];
const DOT_TOP = block(10, 6, 2, 2);
const DOT_LOW = block(10, 10, 2, 2);
/** Where the bottom dot goes round the T, clockwise, a frame at each: out under it, up its left, over its top and down
 * the colon's right, back into the colon. */
const ROUND = [[10, 10], [8, 13], [4, 13], [1, 11], [0, 7], [0, 3], [2, 1], [6, 1], [10, 1], [13, 3], [13, 7], [12, 11]];

/** @param {number[][]} cells */
const pixels = cells => cells.map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1"/>`).join('');

/** The frames of each animation, as the cells each one fills. @type {Readonly<Record<string, { seconds: number, cells: number[][][] }>>} */
const FRAMES = Object.freeze({
  [agentWorking.blink]: { seconds: BLINK_SECONDS, cells: [[...T, ...DOT_TOP, ...DOT_LOW], [...T, ...DOT_LOW], [...T, ...DOT_TOP, ...DOT_LOW], [...T, ...DOT_TOP]] },
  [agentWorking.orbit]: { seconds: ORBIT_SECONDS, cells: ROUND.map(([x, y]) => [...T, ...DOT_TOP, ...block(x, y, 2, 2)]) },
});

/** Seconds on the page's clock, so a mark drawn again (the feed redraws often) picks up where the last one was. */
const clockSeconds = () => performance.now() / SECOND_MS;

/**
 * The mark animated: its frames stacked, each shown for its share of the round. Frame k is shown from k/n of the way
 * round, so its animation starts that far back, and all of them as far again as the clock is into its round.
 * @param {{ seconds: number, cells: number[][][] }} how
 * @param {number} now seconds on the clock
 * @param {string} [at] where it sits inside another svg (a Settings picture): its x and y attributes
 */
function markHtml({ seconds, cells }, now, at = '') {
  const n = cells.length;
  const into = now % seconds;
  const frames = cells.map((frame, k) => `<g style="animation-delay:${(-(into + ((n - k) % n) * seconds / n)).toFixed(3)}s">${pixels(frame)}</g>`).join('');
  return `<svg${at} class="cv-mark-frames" data-frames="${n}" style="--glyph-round:${seconds}s" viewBox="0 0 ${GRID} ${GRID}" width="${GRID}" height="${GRID}" shape-rendering="crispEdges" aria-hidden="true">${frames}</svg>`;
}

/**
 * What shows beside "is working": the pulsing dot, or the animated mark.
 * @param {string} kind one of SETTING_VALUES.agentWorking
 * @param {number} [now] seconds on the clock
 */
export function workingGlyphHtml(kind, now = clockSeconds()) {
  const how = FRAMES[kind];
  return `<span class="cv-glyph" data-glyph="${how ? kind : agentWorking.dot}">${how ? markHtml(how, now) : '<i></i>'}</span>`;
}

/**
 * The animated mark placed inside a picture's svg, at x, y; nothing for the dot, which has no mark.
 * @param {string} kind one of SETTING_VALUES.agentWorking
 * @param {number} x
 * @param {number} y
 * @param {number} [now] seconds on the clock
 */
export const workingMarkAt = (kind, x, y, now = clockSeconds()) => (FRAMES[kind] ? markHtml(FRAMES[kind], now, ` x="${x}" y="${y}"`) : '');
