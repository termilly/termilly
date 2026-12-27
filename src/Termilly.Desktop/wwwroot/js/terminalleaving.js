// @ts-check
// How a closed terminal goes (Settings › Appearance › Layout › Animations › Closing a terminal): switched off as an old
// screen, or dissolved in blocks, while the others wait a moment and then take its room (js/layoutmotion.js). Its shell
// has ended by then and nothing reaches it: only its pane stays, over the layout, until the animation is over or the
// next change to the layout ends it.

import { state } from './store.js';
import { SETTING_VALUES } from './constants.js';
import { TAB_HIDDEN } from './workspacelayer.js';
import { MOVE_MS, IN_PLACE, movesIn, finishMoves, track } from './layoutmotion.js';

const { terminalClose } = SETTING_VALUES;

/** The pane's class on its way out (css/terminalleaving.css). */
const LEAVING = 'leaving';
const FOCUSED = 'focused';
const GLOW = 'pane-glow';

/** An animation's end stays as it is until the pane is taken away. */
const STAYS = 'forwards';

/** How long the others stay where they are first, so what the closed one does is seen. */
const OTHERS_WAIT_MS = 140;

/** Switching off: how long it takes, when it's down to a line and when to a dot (of the whole), and their sizes. */
const OFF_MS = 280;
const LINE_AT = 0.5;
const DOT_AT = 0.9;
const LINE_PX = 2;
const DOT_PX = 3;
const COLLAPSE_EASE = 'cubic-bezier(0.5, 0, 0.8, 0.4)';
const SHRINK_EASE = 'cubic-bezier(0.5, 0, 0.6, 1)';
/** The brightening, over by the time it's a line. */
const GLOW_AFTER_MS = 80;
const GLOW_MS = 60;

/** Dissolving: in this many steps, each taking its share of the blocks. */
const DISSOLVE_MS = 200;
const DISSOLVE_STEPS = 12;
const BLOCK = Object.freeze({ width: 28, height: 18 });
/** A large terminal has larger blocks instead of more, so it costs no more to draw. */
const MAX_BLOCKS = 600;
/** Nothing left to see. */
const NO_BLOCKS = "path('M0 0')";

/** @typedef {{ width: number, height: number }} Size */

/**
 * The blocks a terminal breaks up in, row by row.
 * @param {Size} size
 */
export function blocksOf({ width, height }) {
  const grow = Math.max(1, Math.sqrt(width * height / (BLOCK.width * BLOCK.height * MAX_BLOCKS)));
  const w = Math.ceil(BLOCK.width * grow), h = Math.ceil(BLOCK.height * grow);
  const blocks = /** @type {{ x: number, y: number, width: number, height: number }[]} */ ([]);
  for (let y = 0; y < height; y += h) for (let x = 0; x < width; x += w) blocks.push({ x, y, width: w, height: h });
  return blocks;
}

/**
 * The shapes a dissolving terminal is cut to, step by step: fewer blocks each time, and none at the end.
 * @param {Size} size
 * @param {() => number} [random]
 */
export function dissolveShapes(size, random = Math.random) {
  // Each block goes at a step of its own choosing.
  const blocks = blocksOf(size).map(block => ({ ...block, until: Math.floor(random() * DISSOLVE_STEPS) + 1 }));
  return Array.from({ length: DISSOLVE_STEPS + 1 }, (_, step) => {
    const left = blocks.filter(block => block.until > step);
    return left.length ? `path('${left.map(b => `M${b.x} ${b.y}h${b.width}v${b.height}h${-b.width}z`).join('')}')` : NO_BLOCKS;
  });
}

/** @param {HTMLElement} pane @param {Size} size */
function dissolve(pane, size) {
  // From one shape to the next at once: the blocks go, they don't move.
  const frames = dissolveShapes(size).map(clipPath => ({ clipPath, easing: 'step-end' }));
  return pane.animate(frames, { duration: DISSOLVE_MS, fill: STAYS });
}

/** @param {HTMLElement} pane @param {Size} size */
function switchOff(pane, size) {
  const glow = document.createElement('div');
  glow.className = GLOW;
  pane.append(glow);
  glow.animate([{ opacity: 0 }, { opacity: 1 }], { delay: GLOW_AFTER_MS, duration: GLOW_MS, easing: 'ease-in', fill: STAYS });
  const line = LINE_PX / size.height, dot = `scale(${DOT_PX / size.width}, ${line})`;
  return pane.animate([
    { transform: IN_PLACE, opacity: 1, easing: COLLAPSE_EASE },
    { transform: `scale(1, ${line})`, opacity: 1, offset: LINE_AT, easing: SHRINK_EASE },
    { transform: dot, opacity: 1, offset: DOT_AT },
    { transform: dot, opacity: 0 },
  ], { duration: OFF_MS, fill: STAYS });
}

/** What each choice plays; none for a terminal that's gone at once. @type {Readonly<Record<string, (pane: HTMLElement, size: Size) => Animation>>} */
const WAYS = Object.freeze({ [terminalClose.switchOff]: switchOff, [terminalClose.dissolve]: dissolve });

/**
 * Notes where a terminal about to close is, for its way out; null when it's gone at once: that's the setting, or it
 * isn't on screen (behind another tab, in another workspace or window).
 * @param {HTMLElement} layer its workspace's
 * @param {Tab} tab
 * @returns {{ wait: number, play: (gone: () => void) => void } | null} wait: how long the others stay put; play: puts
 *   its pane back over the layout, drawn without it by then, and calls `gone` once it's over
 */
export function leavingOf(layer, tab) {
  const pane = tab.view?.el, way = WAYS[state.settings.interface.terminalClose];
  if (!way || !pane || document.hidden || !movesIn(layer) || !layer.contains(pane) || pane.classList.contains(TAB_HIDDEN)) return null;
  // Where it really is, and one still on its way out is gone first.
  finishMoves();
  const at = pane.getBoundingClientRect(), from = layer.getBoundingClientRect();
  if (!at.width || !at.height) return null;
  return {
    wait: Math.min(OTHERS_WAIT_MS, MOVE_MS),
    play(gone) {
      pane.classList.remove(FOCUSED);
      pane.classList.add(LEAVING);
      pane.inert = true;
      Object.assign(pane.style, { left: `${at.left - from.left}px`, top: `${at.top - from.top}px`, width: `${at.width}px`, height: `${at.height}px` });
      layer.append(pane);
      track(way(pane, at), () => {
        pane.remove();
        gone();
      });
    },
  };
}
