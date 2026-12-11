// @ts-check
// Which of a turn's lines the Termilly view shows (js/compactlines.js draws them): Minimal the prompt and the final answer,
// Custom the kinds picked in Settings (js/customview.js), Full all of them. Pure: lines in, lines out.

import { COMPACT_KIND, SETTING_VALUES } from './constants.js';
import { DEFAULT_PICKS, pickOfStep } from './customview.js';

/** @typedef {import('./compactsteps.js').CompactLine} CompactLine */
/** @typedef {import('./compactsteps.js').How} How */

const { agentView } = SETTING_VALUES;

/** @param {CompactLine} line */
const endsTurn = line => line.kind === COMPACT_KIND.end || line.kind === COMPACT_KIND.interrupted;

/**
 * A turn's final answer. The agent marks its replies (final): the ones it marked its answer, and none when it marked
 * them all as words on the way (a turn stopped before its answer). A file that doesn't mark them (an older one): the
 * replies after the last tool, or the last reply when it ended on a tool (a last call after its summary), but nothing
 * of a stopped turn's words before its last tool.
 * @template {CompactLine} T
 * @param {T[]} turn
 * @param {T[]} ending its end or interrupted line
 * @returns {T[]}
 */
function answerOf(turn, ending) {
  const replies = turn.filter(line => line.kind === COMPACT_KIND.reply);
  if (replies.some(line => line.final != null)) return replies.filter(line => line.final === true);
  const lastTool = turn.findLastIndex(line => line.kind === COMPACT_KIND.tool);
  const after = turn.slice(lastTool + 1).filter(line => line.kind === COMPACT_KIND.reply);
  if (after.length || ending.some(line => line.kind === COMPACT_KIND.interrupted)) return after;
  return replies.slice(-1);
}

/**
 * What the minimal view shows of a turn: its prompt and, once it's over, the agent's final answer and how it ended.
 * A turn is over when it ended or was stopped, when a newer one follows, or when the agent no longer works on it.
 * @template {CompactLine} T
 * @param {T[]} turn
 * @param {boolean} live whether the agent still works on this turn
 * @returns {T[]}
 */
function finalOf(turn, live) {
  const prompt = turn.filter(line => line.kind === COMPACT_KIND.prompt);
  const ending = turn.filter(endsTurn);
  if (live && !ending.length) return prompt;
  return [...prompt, ...answerOf(turn, ending), ...ending];
}

/**
 * What the Custom view shows of a turn: the prompt, the final answer and that it was stopped always, the rest by its
 * picks. While the turn runs, only a reply the agent marked as its answer counts as one: which of the others is the
 * last isn't known yet.
 * @template {CompactLine} T
 * @param {T[]} turn
 * @param {Readonly<ViewPicks>} picks
 * @param {boolean} live whether the agent still works on this turn
 * @returns {T[]}
 */
function pickedOf(turn, picks, live) {
  const ending = turn.filter(endsTurn);
  const answer = new Set(live && !ending.length ? turn.filter(line => line.kind === COMPACT_KIND.reply && line.final === true) : answerOf(turn, ending));
  return turn.filter(line => {
    switch (line.kind) {
      case COMPACT_KIND.reply: return picks.words || answer.has(line);
      case COMPACT_KIND.thinking: return picks.thinking;
      case COMPACT_KIND.tool: return picks[pickOfStep(line)];
      case COMPACT_KIND.end: return picks.end;
      default: return true;
    }
  });
}

/**
 * The lines of a turn a view shows; null when it shows them all.
 * @template {CompactLine} T
 * @param {T[]} turn
 * @param {How} how how.live: whether the agent still works on this turn
 * @returns {Set<T> | null}
 */
export function shownLines(turn, how) {
  if (how.amount === agentView.minimal) return new Set(finalOf(turn, !!how.live));
  if (how.amount === agentView.custom) return new Set(pickedOf(turn, how.picks ?? DEFAULT_PICKS, !!how.live));
  return null;
}
