// @ts-check
// Terminals, Time line and Contents were items of their own beside a chat, and small bars of their own in Agentic; now
// they're one, Activity, with the prompts of Contents in its time line. What was saved then becomes that once, as the page's state is read: Activity is
// where the first of them was, with the parts that showed.

import { ACTIVITY_PARTS, SIDE_ITEM, FORM, PART, startOf } from './focussiderules.js';

const { activity, terminals, timeline } = SIDE_ITEM;
/** Contents as it was saved: the prompts, as a list or as marks. */
const CONTENTS = 'contents';
const JOINED = Object.freeze([...ACTIVITY_PARTS, CONTENTS]);
const isJoined = (/** @type {unknown} */ id) => JOINED.some(one => one === id);
/** @param {unknown} list @returns {string[]} */
const listed = list => (Array.isArray(list) ? list : []);
/** A list with Activity where the first of them was. @param {unknown} list */
const joined = list => [...new Set(listed(list).map(id => (isJoined(id) ? activity : id)))];
const without = (/** @type {unknown} */ list) => listed(list).filter(id => !isJoined(id));

/** What the joined one leaves out: what didn't show. @param {string[]} shown @param {Record<string, string[]> | undefined} off */
function hiddenOf(shown, off) {
  const hidden = [...(shown.includes(terminals) ? [] : [terminals]), ...(shown.includes(timeline) || shown.includes(CONTENTS) ? [] : [timeline])];
  const line = shown.includes(CONTENTS) ? off?.[timeline] : [...listed(off?.[timeline]), PART.contents];
  return { ...off, ...(hidden.length ? { [activity]: hidden } : {}), ...(line ? { [timeline]: line } : {}) };
}

/** @param {unknown} sides @param {string[]} small those that were small bars @returns {unknown} */
function joinedSides(sides, small) {
  const { left, right, forms, off, ...rest } = /** @type {Partial<ChatSides>} */ (sides ?? {});
  const beside = [...listed(left), ...listed(right)].filter(isJoined);
  if (!beside.length && !small.length) return sides;
  const shown = [...beside, ...small], first = joined(left), { [CONTENTS]: prompts, ...kept } = forms ?? {};
  const marks = prompts === FORM.marks && !shown.includes(timeline) ? { [timeline]: FORM.marks } : {};
  return { ...rest, left: first, right: joined(right).filter(id => id !== activity || !first.includes(activity)), forms: { ...kept, ...marks }, off: hiddenOf(shown, off) };
}

/** What stood beside the chat for a choice in Settings nobody changed, before. */
const BEFORE = Object.freeze([CONTENTS, terminals]);

/**
 * The three as small bars: Activity is one only where none of them stood beside the chat in Agentic, else it stays there.
 * @param {Partial<AgenticBar>} bar
 * @param {unknown} sides what was saved for the choice in Settings
 * @param {string} choice
 */
function joinedBar(bar, sides, choice) {
  const { items, off, titled } = bar, away = [...listed(items), ...listed(off)];
  if (![...away, ...listed(titled)].some(isJoined)) return bar;
  const { left, right } = /** @type {Partial<ChatSides>} */ (sides ?? {});
  const stood = sides ? [...listed(left), ...listed(right)].filter(isJoined) : startOf(choice).left.includes(activity) ? BEFORE : [];
  const beside = stood.some(part => !away.includes(part)), small = !beside && listed(items).some(isJoined);
  return {
    ...bar,
    ...(items ? { items: small ? joined(items) : without(items) } : {}),
    titled: small ? joined(titled) : without(titled),
    off: beside || small ? without(off) : joined(off),
  };
}

/**
 * What stands beside a chat and round it as saved, with the three made one. The same come back where there's nothing to join.
 * @param {Record<string, unknown>} sides by the choice in Settings
 * @param {Partial<AgenticBar>} bar
 * @param {string} choice the one in Settings now
 */
export function withActivity(sides, bar, choice) {
  const small = listed(bar.items).filter(isJoined), start = startOf(choice);
  // Nothing was changed of a choice that starts without them: what the small bars had is noted there.
  const all = small.length && !sides[choice] && !start.left.includes(activity) ? { ...sides, [choice]: start } : sides;
  return {
    chatSides: /** @type {Record<string, ChatSides>} */ (Object.fromEntries(Object.entries(all).map(([of, saved]) => [of, joinedSides(saved, of === choice ? small : [])]))),
    agenticBar: joinedBar(bar, sides[choice], choice),
  };
}
