// @ts-check
// Undo and Redo for the Notepad's Rich view (js/notepadrich.js): the page's text after each change, with where the
// caret was. Keys typed close together are one step, as in a text box; a formatting command is always a step of its
// own.

/** Typing this soon after the last key joins its step. */
export const JOIN_TYPING_MS = 800;
/** The most steps kept back; the oldest go first. */
export const MAX_STEPS = 200;

/**
 * @template T
 * @param {() => number} now the clock, in milliseconds
 */
export function editHistory(now) {
  /** @type {T[]} */
  let steps = [];
  let at = -1;
  let typedAt = Number.NEGATIVE_INFINITY;
  return {
    /** Starts again from this state (a page shown anew). @param {T} state */
    reset(state) {
      steps = [state];
      at = 0;
      typedAt = Number.NEGATIVE_INFINITY;
    },
    /**
     * A change made: `typing` joins it to the step before when that was typing a moment ago.
     * @param {T} state @param {boolean} typing
     */
    record(state, typing) {
      const time = now();
      const joins = typing && at > 0 && at === steps.length - 1 && time - typedAt < JOIN_TYPING_MS;
      typedAt = typing ? time : Number.NEGATIVE_INFINITY;
      if (joins) return void (steps[at] = state);
      steps = steps.slice(0, at + 1);
      steps.push(state);
      if (steps.length > MAX_STEPS) steps.shift();
      at = steps.length - 1;
    },
    /** The state before the last change, or null when there's none. @returns {T | null} */
    undo() {
      if (at <= 0) return null;
      typedAt = Number.NEGATIVE_INFINITY;
      return steps[--at];
    },
    /** The change undone last, again, or null. @returns {T | null} */
    redo() {
      if (at >= steps.length - 1) return null;
      typedAt = Number.NEGATIVE_INFINITY;
      return steps[++at];
    },
  };
}
