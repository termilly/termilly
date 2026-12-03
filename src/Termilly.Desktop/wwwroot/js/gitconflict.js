// Merge conflicts in the Git window (#113): what each conflict of a file is settled to, and the file written from
// that. Pure, so it's tested on its own (tests/js/gitconflict.test.mjs); gitmerge.js draws it.

/** Which side's lines a conflict takes: the one checked out (ours), the one coming in (theirs), or both. */
export const SIDE_TAKE = Object.freeze({ ours: 'ours', theirs: 'theirs', both: 'both' });

/** Your side's name, whichever side it is. */
const YOURS = 'Yours';

/** git's marker lines, as it writes them (merge.conflictStyle merge). */
const MARK = Object.freeze({ ours: '<<<<<<<', split: '=======', theirs: '>>>>>>>' });

/**
 * @typedef {{ same?: string[] | null, ours?: string[] | null, theirs?: string[] | null }} ConflictPart
 * @typedef {{ path: string, oursLabel: string, theirsLabel: string, parts: ConflictPart[], version: string }} ConflictFile
 * @typedef {{ ours: Set<number>, theirs: Set<number>, text: string | null }} ConflictChoice
 *   The lines picked from each side (by their place on that side), or the text typed in the result, which wins.
 */

/** @param {ConflictPart} part */
const isConflict = part => !part.same;

/**
 * The file's conflicts, each with its place among the parts.
 * @param {ConflictFile} file
 * @returns {{ index: number, part: ConflictPart }[]}
 */
export const conflictsOf = file => file.parts.flatMap((part, index) => (isConflict(part) ? [{ index, part }] : []));

/** @param {ConflictFile} file @returns {ConflictChoice[]} one per conflict, nothing picked yet */
export const newChoices = file => conflictsOf(file).map(() => ({ ours: new Set(), theirs: new Set(), text: null }));

/** @param {ConflictChoice} choice */
export const isSettled = choice => choice.text !== null || choice.ours.size > 0 || choice.theirs.size > 0;

/** @param {ConflictChoice[]} choices */
export const allSettled = choices => choices.every(isSettled);

/** @param {string[] | null | undefined} lines */
const allOf = lines => new Set((lines ?? []).map((_, i) => i));

/**
 * Takes a side's lines, or both (the checked-out side's first), in place of whatever was picked or typed.
 * @param {ConflictChoice} choice @param {ConflictPart} part @param {string} side one of SIDE_TAKE
 */
export function take(choice, part, side) {
  choice.ours = side === SIDE_TAKE.theirs ? new Set() : allOf(part.ours);
  choice.theirs = side === SIDE_TAKE.ours ? new Set() : allOf(part.theirs);
  choice.text = null;
}

/**
 * Keep these lines: adds all of one side; when all of it was kept already, takes it away again.
 * @param {ConflictChoice} choice @param {ConflictPart} part @param {'ours' | 'theirs'} side
 */
export function keepSide(choice, part, side) {
  const lines = part[side] ?? [];
  choice[side] = choice[side].size === lines.length && lines.length > 0 ? new Set() : allOf(lines);
  choice.text = null;
}

/**
 * Picks or unpicks one line of a side, by its line number there.
 * @param {ConflictChoice} choice @param {'ours' | 'theirs'} side @param {number} line
 */
export function toggleLine(choice, side, line) {
  const picked = choice[side];
  if (picked.has(line)) picked.delete(line);
  else picked.add(line);
  choice.text = null;
}

/** @param {ConflictChoice} choice @param {string} text what was typed in the result for this conflict */
export function edit(choice, text) {
  choice.text = text;
}

/** @param {Set<number>} picked @param {string[] | null | undefined} lines */
const pickedOf = (picked, lines) => (lines ?? []).filter((_, i) => picked.has(i));

/**
 * The lines a conflict is settled to: what was typed, else the lines picked in the file's order.
 * @param {ConflictPart} part @param {ConflictChoice} choice
 * @returns {string[]}
 */
export function chosenLines(part, choice) {
  if (choice.text !== null) return choice.text === '' ? [] : choice.text.replace(/\r\n/g, '\n').split('\n');
  return [...pickedOf(choice.ours, part.ours), ...pickedOf(choice.theirs, part.theirs)];
}

/**
 * The file to write: settled conflicts as chosen, the rest with git's markers and labels as they were.
 * @param {ConflictFile} file @param {ConflictChoice[]} choices one per conflict, in order
 */
export function fileText(file, choices) {
  let next = 0;
  const lines = file.parts.flatMap(part => {
    if (!isConflict(part)) return part.same ?? [];
    const choice = choices[next++];
    if (isSettled(choice)) return chosenLines(part, choice);
    return [`${MARK.ours} ${file.oursLabel}`, ...(part.ours ?? []), MARK.split, ...(part.theirs ?? []), `${MARK.theirs} ${file.theirsLabel}`];
  });
  return lines.map(line => `${line}\n`).join('');
}

/**
 * What each side is called. In a team run's folder the team's branch is checked out and yours comes in; in your own
 * merge, yours is checked out.
 * @param {boolean} teamRun
 */
export const sideNames = teamRun => (teamRun ? { ours: 'The team\'s', theirs: YOURS } : { ours: YOURS, theirs: 'Incoming' });

/**
 * The agent's answer as a reason and the lines: what comes before the --- line, and after it.
 * @param {string} answer
 */
export function readSuggestion(answer) {
  const lines = answer.replace(/\r\n/g, '\n').split('\n');
  const split = lines.findIndex(line => line.trim() === '---');
  if (split < 0) return { why: '', lines: trimFences(lines) };
  return { why: lines.slice(0, split).join(' ').trim(), lines: trimFences(lines.slice(split + 1)) };
}

/** A code fence's mark, which an agent may wrap the lines in. */
const CODE_FENCE = '```';

/** @param {string[]} lines without code fences or empty lines around them */
function trimFences(lines) {
  const kept = [...lines];
  const blank = (/** @type {string | undefined} */ line) => !line?.trim();
  const fence = (/** @type {string | undefined} */ line) => !!line?.trim().startsWith(CODE_FENCE);
  while (kept.length && blank(kept[0])) kept.shift();
  while (kept.length && blank(kept.at(-1))) kept.pop();
  if (fence(kept[0])) kept.shift();
  if (fence(kept.at(-1))) kept.pop();
  return kept;
}
