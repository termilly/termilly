// @ts-check
// Implement's window in words: what each choice is called, and the run plan at its side, which says step by step what Start
// does with the setup shown. Pure (tests/js/implementwords.test.mjs).

import { ALLOW, FINISH, RUN } from './todoplan.js';
import { AS, FOCUS, SPLIT, START, WHEN, atOnceOf, isEach, isSplit } from './implementsetup.js';

/** @typedef {import('./implementsetup.js').Setup} Setup */
/** @typedef {import('./implementsetup.js').AgentPick} AgentPick */
/** @typedef {import('./implementsource.js').Source} Source */
/** @typedef {import('./implementsource.js').SourceItem} SourceItem */
/** @typedef {readonly (readonly [string, string])[]} Choices a value and what it's called */

/**
 * What the window shows: where it was opened from, the setup, and what's this job's own (a preset doesn't keep it).
 * @typedef {object} Draft
 * @property {Source} source
 * @property {Setup} setup
 * @property {string} preset
 * @property {SourceItem[]} items
 * @property {string} branch
 * @property {{ title: string, by: AgentPick }[]} parts
 * @property {string} note
 * @property {Set<string>} gets
 */

/**
 * The names the words need, from what's installed and known.
 * @typedef {{ agent: (kind: string) => string, model: (pick: AgentPick) => string, team: (id: string) => string, startAt: (start: string) => string }} Names
 *   model: '' for its own; startAt: the time a start is at
 */

/** What a segment, a menu and a stage draw. */
export const STAGE_ICON = Object.freeze({ wait: 'clock', branch: 'branch', split: 'split', work: 'code', team: 'team', check: 'tick', review: 'eye', done: 'tick' });

/** @type {Choices} */
export const AS_CHOICES = Object.freeze([[AS.each, 'Each on its own'], [AS.one, 'All as one job']]);
/** @type {Choices} */
const SPLIT_CHOICES = Object.freeze([[SPLIT.one, 'Keep as one task'], [SPLIT.auto, 'Auto-split'], [SPLIT.mine, 'Define subtasks']]);
/** @type {Choices} */
export const FOCUS_CHOICES = Object.freeze(Object.values(FOCUS).map(focus => /** @type {const} */ ([focus, focus || 'General review'])));
/** @type {Choices} */
export const PASS_CHOICES = Object.freeze([['', 'All must agree'], ['1', 'One is enough']]);
/** @type {Choices} */
export const WHEN_CHOICES = Object.freeze([[WHEN.part, 'After each subtask'], [WHEN.end, 'Once, at the end']]);
/** @type {Choices} */
export const RUN_CHOICES = Object.freeze([[RUN.terminal, 'New terminal'], [RUN.silent, 'Silent']]);
/** @type {Choices} */
const ALLOW_CHOICES = Object.freeze([[ALLOW.ask, 'Ask me'], [ALLOW.edits, 'Allow edits'], [ALLOW.all, 'Allow everything']]);
/** @type {Choices} */
const FINISH_CHOICES = Object.freeze([[FINISH.leave, 'Leave the changes'], [FINISH.commit, 'Commit'], [FINISH.pr, 'Open a pull request']]);

/** @param {Choices} choices @param {string} value */
export const labelIn = (choices, value) => choices.find(([v]) => v === value)?.[1] ?? value;

/** How many issues or tasks, in words. @param {Source} source @param {number} count */
export const countWords = ({ noun }, count) => `${count} ${count === 1 ? noun : `${noun}s`}`;

/** Whether each of several is on its own. @param {Draft} draft */
export const eachOf = ({ setup, source }) => isEach(setup, source.many);
/** Whether the subtasks are the issues or tasks picked. @param {Draft} draft */
export const partsAreItems = ({ setup, source }) => source.many && !setup.team && setup.as === AS.one && setup.split === SPLIT.mine;

/**
 * How the work can be split: several as one job have themselves as the subtasks; each on its own has none of yours.
 * @param {Draft} draft
 * @returns {Choices}
 */
export function splitChoices(draft) {
  const { noun, many } = draft.source;
  if (!many) return SPLIT_CHOICES;
  if (eachOf(draft)) return SPLIT_CHOICES.filter(([value]) => value !== SPLIT.mine);
  return [[SPLIT.one, 'Keep as one job'], [SPLIT.mine, `A subtask for each ${noun}`], [SPLIT.auto, 'Auto-split']];
}

/** What it may do without asking: silently, there's nobody to ask. @param {Setup} setup */
export const allowChoices = ({ run }) => ALLOW_CHOICES.filter(([value]) => value !== ALLOW.ask || run !== RUN.silent);

/**
 * What can become of the changes: a team commits as it goes, and a pull request needs GitHub and a branch of its own.
 * @param {Draft} draft
 */
export function finishChoices({ setup, source }) {
  const team = !!setup.team || isSplit(setup);
  return FINISH_CHOICES.filter(([value]) => value === FINISH.leave || (value === FINISH.commit ? !team && setup.tree : source.gitHub !== false && (team || setup.tree)));
}

/** When it can start. @param {Names} names @param {boolean} resets @returns {Choices} */
export const startChoices = (names, resets) => [
  [START.now, 'Start now'], ...(resets ? [/** @type {const} */ ([START.reset, `After the limit resets, ${names.startAt(START.reset)}`])] : []), [START.night, names.startAt(START.night)],
];

/** An agent as a row names it: its model, else its own name. @param {AgentPick} pick @param {Names} names */
const shortName = (pick, names) => names.model(pick) || names.agent(pick.agent);
/** An agent with its model. @param {AgentPick} pick @param {Names} names */
export const longName = (pick, names) => [names.agent(pick.agent), names.model(pick)].filter(Boolean).join(' · ');

/** @typedef {{ icon: string, title: string, says: string }} Stage */

/** @param {Draft} draft @param {Names} names @returns {Stage[]} */
function waitStage({ setup }, names) {
  if (setup.start === START.now) return [];
  const says = setup.start === START.reset ? `Until the limit resets, ${names.startAt(START.reset)}` : `Until ${names.startAt(START.night).replace(/^\D+/, '')}`;
  return [{ icon: STAGE_ICON.wait, title: 'Wait', says }];
}

/** Whether the work gets worktrees: asked for, or because agents work side by side. @param {Setup} setup */
export const hasTree = setup => setup.tree || !!setup.team || isSplit(setup);

/** @param {Draft} draft @returns {Stage[]} */
function placeStage(draft) {
  const { setup, source, branch } = draft;
  if (!source.git) return [];
  if (!hasTree(setup) && !partsAreItems(draft)) return [{ icon: STAGE_ICON.branch, title: 'Use current checkout', says: source.branch }];
  return [{ icon: STAGE_ICON.branch, title: 'Create worktree', says: eachOf(draft) ? 'On a branch of its own' : branch.trim() || 'Enter a branch name' }];
}

/** @param {Draft} draft @returns {Stage[]} */
function splitStage(draft) {
  const { setup, items, parts } = draft;
  if (!isSplit(setup)) return [];
  const mine = setup.split === SPLIT.mine;
  const count = partsAreItems(draft) || draft.source.many ? items.length : parts.length;
  return [{
    icon: STAGE_ICON.split, title: mine ? `${count} ${count === 1 ? 'subtask' : 'subtasks'}` : 'Agent plans subtasks',
    says: asksPlan(setup) ? 'Wait for your approval' : 'Continue automatically',
  }];
}

/** Whether a plan is made that waits for the user: subtasks the user wrote are no plan to approve. @param {Setup} setup */
export const asksPlan = setup => setup.approval && (setup.split === SPLIT.auto || (!!setup.team && isSplit(setup)));

/** @param {Draft} draft @param {Names} names @returns {Stage} */
function workStage(draft, names) {
  const { setup, items, parts } = draft;
  if (setup.team) return { icon: STAGE_ICON.team, title: names.team(setup.team), says: `${longName(setup.by, names)} leads` };
  const each = eachOf(draft);
  const own = each || partsAreItems(draft) ? items.map(item => item.by ?? setup.by) : setup.split === SPLIT.mine ? parts.map(part => part.by) : [];
  const who = own.length ? [...new Set(own.map(pick => shortName(pick, names)))].join(' + ') : longName(setup.by, names);
  return { icon: STAGE_ICON.work, title: 'Implement', says: isSplit(setup) && !each ? `${who} · ${setup.atOnce} at once` : who };
}

/** What becomes of it, for one and for each of several. */
const HANDED = Object.freeze({
  one: Object.freeze({ [FINISH.leave]: 'Move to Review without merging', [FINISH.commit]: 'Commit, then move to Review', [FINISH.pr]: 'Push and open a pull request' }),
  each: Object.freeze({ [FINISH.leave]: 'Moves to Review as it finishes', [FINISH.commit]: 'Commit, then move to Review', [FINISH.pr]: 'Its own pull request' }),
});

/**
 * The run plan's steps for a setup.
 * @param {Draft} draft
 * @param {Names} names
 * @returns {Stage[]}
 */
export function stagesOf(draft, names) {
  const { setup } = draft;
  const check = setup.check.trim();
  return [
    ...waitStage(draft, names), ...placeStage(draft), ...splitStage(draft), workStage(draft, names),
    ...(check ? [{ icon: STAGE_ICON.check, title: 'Check', says: check }] : []),
    ...(setup.reviewers.length ? [{ icon: STAGE_ICON.review, title: 'Review & fix', says: setup.reviewers.map(r => shortName(r, names)).join(' + ') }] : []),
    { icon: STAGE_ICON.done, title: 'Hand off to you', says: /** @type {Record<string, string>} */ (eachOf(draft) ? HANDED.each : HANDED.one)[setup.finish] },
  ];
}

/** What the run plan starts with for several each on its own; '' else. @param {Draft} draft */
export function eachWords(draft) {
  if (!eachOf(draft)) return '';
  const count = draft.items.length;
  const atOnce = atOnceOf(draft.setup, count);
  return `For each of the ${countWords(draft.source, count)}, ${atOnce === 1 ? 'one after another' : `${atOnce} at once`}`;
}

/** What Start is called. @param {Draft} draft */
export const startLabel = draft => (draft.setup.start !== START.now ? 'Schedule' : eachOf(draft) ? `Start ${countWords(draft.source, draft.items.length)}` : 'Start implementation');
