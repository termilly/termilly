// @ts-check
// Up and Down in the Chat view's prompt box bring back the earlier prompts, as the agent's own input line does: Up in
// an empty box shows the newest, again the one before it; Down goes back, and past the newest to the empty box. In a
// prompt of several lines they move through its lines first. Words the user typed or changed are never replaced.

/**
 * The prompt box as a key finds it: its text, and where its caret is.
 * @typedef {{ value: string, caret: number }} Box
 */

/** Where the caret has no line above it, or none below it. */
const onFirstLine = (/** @type {Box} */ box) => !box.value.slice(0, box.caret).includes('\n');
const onLastLine = (/** @type {Box} */ box) => !box.value.slice(box.caret).includes('\n');

/**
 * The earlier prompts newest first, one of each in a row.
 * @param {string[]} sent oldest first
 */
const newestFirst = sent => sent.filter((text, i) => text.trim() && text !== sent[i + 1]).reverse();

/** One prompt box's walk through its earlier prompts. */
export function promptHistory() {
  let at = -1;
  /** The prompt the box was given last: the box still shows it, unchanged, while it's walked through. */
  let shown = '';
  /**
   * Whether the box shows the prompt it was given, still at its place among the prompts now (another session's
   * prompts, or words the user typed, end the walk).
   * @param {Box} box
   * @param {string[]} list
   */
  const walking = (box, list) => at >= 0 && box.value === shown && list[at] === shown;
  const show = (/** @type {string[]} */ list, /** @type {number} */ to) => {
    at = to;
    shown = to < 0 ? '' : list[to];
    return shown;
  };
  return {
    /**
     * Up: the prompt to put in the box, or null to leave the key to the box.
     * @param {Box} box
     * @param {string[]} sent the prompts sent so far, oldest first
     */
    up(box, sent) {
      if (!onFirstLine(box)) return null;
      const list = newestFirst(sent);
      if (!walking(box, list)) {
        at = -1;
        if (box.value) return null;
      }
      return at + 1 < list.length ? show(list, at + 1) : null;
    },
    /**
     * Down: the prompt to put in the box (the empty box past the newest), or null to leave the key to the box.
     * @param {Box} box
     * @param {string[]} sent the prompts sent so far, oldest first
     */
    down(box, sent) {
      const list = newestFirst(sent);
      if (!walking(box, list) || !onLastLine(box)) return null;
      return show(list, at - 1);
    },
    /** The user typed in the box: what it shows is their words now. */
    typed() {
      at = -1;
    },
  };
}
