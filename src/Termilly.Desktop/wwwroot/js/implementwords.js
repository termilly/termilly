// @ts-check
// Implement's window in words: what each choice is called, and the run plan at its side, which says step by step what Start
// does with the setup shown. Pure (tests/js/implementwords.test.mjs).

import { ALLOW, FINISH, RUN } from './todoplan.js';
import { START, atOnceOf } from './implementsetup.js';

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
 * @property {string} branch for one: each of several has its own
 * @property {string} note
 * @property {Set<string>} gets
 */

/**
 * The names the words need, from what's installed and known.
 * @typedef {{ agent: (kind: string) => string, model: (pick: AgentPick) => string, member: (pick: AgentPick) => string, startAt: (start: string) => string }} Names
 *   model: '' for its own; member: the team member's name, '' when it isn't one; startAt: the time a start is at
 */

/** The work stage's title. */
const IMPLEMENT = 'Implement';

/** What a segment, a menu and a stage draw. */
export const STAGE_ICON = Object.freeze({ wait: 'clock', branch: 'branch', work: 'code', check: 'tick', review: 'eye', done: 'tick' });

/** @type {Choices} */
export const PASS_CHOICES = Object.freeze([['', 'All must agree'], ['1', 'One is enough']]);
/** @type {Choices} */
export const RUN_CHOICES = Object.freeze([[RUN.terminal, 'New terminal'], [RUN.silent, 'Silent']]);
/** @type {Choices} */
const ALLOW_CHOICES = Object.freeze([[ALLOW.ask, 'Ask me'], [ALLOW.edits, 'Allow edits'], [ALLOW.all, 'Allow everything']]);
/** @type {Choices} */
const FINISH_CHOICES = Object.freeze([[FINISH.leave, 'Leave the changes'], [FINISH.commit, 'Commit'], [FINISH.pr, 'Open a pull request']]);

/** An effort as it's shown: its word, capitalised; 'Default' for the model's own. @param {string} effort */
export const effortName = effort => (effort ? effort.charAt(0).toUpperCase() + effort.slice(1) : 'Default');

/** @param {Choices} choices @param {string} value */
export const labelIn = (choices, value) => choices.find(([v]) => v === value)?.[1] ?? value;

/** How many issues or tasks, in words. @param {Source} source @param {number} count */
export const countWords = ({ noun }, count) => `${count} ${count === 1 ? noun : `${noun}s`}`;

/** What it may do without asking: silently, there's nobody to ask. @param {Setup} setup */
export const allowChoices = ({ run }) => ALLOW_CHOICES.filter(([value]) => value !== ALLOW.ask || run !== RUN.silent);

/**
 * What can become of the changes: a commit needs a branch of its own, and a pull request GitHub too.
 * @param {Draft} draft
 */
export function finishChoices({ setup, source }) {
  return FINISH_CHOICES.filter(([value]) => value === FINISH.leave || (setup.tree && (value === FINISH.commit || source.gitHub !== false)));
}

/** When it can start. @param {Names} names @param {boolean} resets @returns {Choices} */
export const startChoices = (names, resets) => [
  [START.now, 'Start now'], ...(resets ? [/** @type {const} */ ([START.reset, `After the limit resets, ${names.startAt(START.reset)}`])] : []), [START.night, names.startAt(START.night)],
];

/** An agent as a row names it: the member it is, else its model, else its own name. @param {AgentPick} pick @param {Names} names */
const shortName = (pick, names) => names.member(pick) || names.model(pick) || names.agent(pick.agent);
/** An agent with its model. @param {AgentPick} pick @param {Names} names */
export const longName = (pick, names) => [names.agent(pick.agent), names.model(pick)].filter(Boolean).join(' · ');

/** @typedef {{ icon: string, title: string, says: string }} Stage */

/** @param {Draft} draft @param {Names} names @returns {Stage[]} */
function waitStage({ setup }, names) {
  if (setup.start === START.now) return [];
  const says = setup.start === START.reset ? `Until the limit resets, ${names.startAt(START.reset)}` : `Until ${names.startAt(START.night).replace(/^\D+/, '')}`;
  return [{ icon: STAGE_ICON.wait, title: 'Wait', says }];
}

/** @param {Draft} draft @returns {Stage[]} */
function placeStage(draft) {
  const { setup, source, branch } = draft;
  if (!source.git) return [];
  if (!setup.tree) return [{ icon: STAGE_ICON.branch, title: 'Use current checkout', says: source.branch }];
  return [{ icon: STAGE_ICON.branch, title: 'Create worktree', says: source.many ? 'On a branch of its own' : branch.trim() || 'Enter a branch name' }];
}

/** @param {Draft} draft @param {Names} names @returns {Stage} */
function workStage(draft, names) {
  const { setup, source, items } = draft;
  if (source.many) return { icon: STAGE_ICON.work, title: IMPLEMENT, says: [...new Set(items.map(item => shortName(item.by ?? setup.by, names)))].join(' + ') };
  if (setup.by.member === '') return { icon: STAGE_ICON.work, title: IMPLEMENT, says: NO_BUILDER };
  const name = names.member(setup.by);
  return { icon: STAGE_ICON.work, title: name ? `${IMPLEMENT} · ${name}` : IMPLEMENT, says: longName(setup.by, names) };
}

/** The work stage while no builder is picked. */
export const NO_BUILDER = 'No builder yet';

/** A reviewer's stage. @param {AgentPick} pick @param {Names} names @returns {Stage} */
const reviewStage = (pick, names) => ({ icon: STAGE_ICON.review, title: `Review · ${shortName(pick, names)}`, says: longName(pick, names) });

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
    ...waitStage(draft, names), ...placeStage(draft), workStage(draft, names),
    ...(check ? [{ icon: STAGE_ICON.check, title: 'Check', says: check }] : []),
    ...setup.reviewers.map(r => reviewStage(r, names)),
    { icon: STAGE_ICON.done, title: 'Hand off to you', says: /** @type {Record<string, string>} */ (draft.source.many ? HANDED.each : HANDED.one)[setup.finish] },
  ];
}

/** What the run plan starts with for several; '' for one. @param {Draft} draft */
export function eachWords(draft) {
  const count = draft.items.length;
  if (count === 1) return '';
  const atOnce = atOnceOf(draft.setup, count);
  return `For each of the ${countWords(draft.source, count)}, ${atOnce === 1 ? 'one after another' : `${atOnce} at once`}`;
}

/** What Start is called. @param {Draft} draft */
export const startLabel = draft => (draft.setup.start !== START.now ? 'Schedule' : draft.source.many ? `Start ${countWords(draft.source, draft.items.length)}` : 'Start implementation');
