// @ts-check
// Which step each code block of a chat is at (collapsed, a card, beside the chat), and what else the user opened in it.
// One at a time stands beside the chat: the one there before goes back to a card. Pure.

import { SETTING_VALUES } from './constants.js';
import { stepsOf } from './codehtml.js';

const { codeStep: STEP } = SETTING_VALUES;

/** @typedef {{ id: string, block: import('./codeblocks.js').CodeBlock }} Placed a code block and its id in the chat */

/**
 * The steps of one chat's code blocks: as the user picked, or else as Settings has new ones start. Started beside, only
 * the newest long one is, until the user moves it.
 */
export function codeSteps() {
  /** @type {Map<string, string>} */
  const picked = new Map();
  const whole = new Set(), comparing = new Set();
  /** The one the user put beside the chat, or null; the newest long one then. @type {{ id: string | null, newest: string | null } | null} */
  let beside = null;
  const flip = (/** @type {Set<unknown>} */ set, /** @type {string} */ id) => (set.has(id) ? set.delete(id) : set.add(id));

  /** @param {Placed[]} blocks */
  const newestLong = blocks => blocks.findLast(({ block }) => stepsOf(block).includes(STEP.beside))?.id ?? null;
  /**
   * The block beside the chat, or null.
   * @param {Placed[]} blocks
   * @param {string} start the step new ones start at
   */
  const besideId = (blocks, start) => {
    const newest = newestLong(blocks);
    if (start === STEP.beside && beside?.newest !== newest) return newest && picked.has(newest) ? null : newest;
    return blocks.some(({ id }) => id === beside?.id) ? beside?.id ?? null : null;
  };
  return {
    besideId,
    /** @param {Placed} placed @param {Placed[]} blocks @param {string} start */
    stepOf(placed, blocks, start) {
      if (besideId(blocks, start) === placed.id) return STEP.beside;
      return picked.get(placed.id) ?? (start === STEP.bar ? STEP.bar : STEP.card);
    },
    /** @param {string} id @param {string} step @param {Placed[]} blocks @param {string} start */
    go(id, step, blocks, start) {
      const was = besideId(blocks, start);
      if (step === STEP.beside) {
        if (was && was !== id) picked.set(was, STEP.card);
        picked.delete(id);
        beside = { id, newest: newestLong(blocks) };
        return;
      }
      picked.set(id, step);
      if (was === id) beside = { id: null, newest: newestLong(blocks) };
    },
    /** Every block at once: collapsed, or as cards. @param {string} step @param {Placed[]} blocks */
    all(step, blocks) {
      for (const { id } of blocks) picked.set(id, step);
      beside = { id: null, newest: newestLong(blocks) };
    },
    isWhole: (/** @type {string} */ id) => whole.has(id),
    flipWhole: (/** @type {string} */ id) => flip(whole, id),
    isComparing: (/** @type {string} */ id) => comparing.has(id),
    flipComparing: (/** @type {string} */ id) => flip(comparing, id),
  };
}
