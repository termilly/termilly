// @ts-check
// What Implement's window sets up (js/implementwindow.js): the agent that does the work, who reviews it, where it goes, its
// limits, and how it runs. The presets that fill it in, and how it becomes To do's plan (js/todoplan.js) and back.
// Rules only: no page, no store (tests/js/implementsetup.test.mjs).

import { AGENT_KIND, TEAM_ROLE } from './constants.js';
import { ALLOW, FINISH, ROUNDS, RUN, fitPlan } from './todoplan.js';
import { memberOf, membersFor, pickOfMember } from './implementmembers.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {import('./todoplan.js').ImplementPlan} ImplementPlan */
/** @typedef {import('./implementmembers.js').TeamMember} TeamMember */

/** When it starts. */
export const START = Object.freeze({ now: 'now', reset: 'reset', night: 'night' });

/**
 * The limits, each off until it's added: what the Limits list calls it, its step, its ends, and what it starts with.
 * @typedef {{ label: string, step: number, min: number, max: number, first: number }} LimitRule
 * @type {Readonly<Record<LimitName, LimitRule>>}
 */
export const LIMITS = Object.freeze({
  turns: { label: 'Total agent turns', step: 5, min: 5, max: 995, first: 30 },
  minutes: { label: 'Time (min)', step: 5, min: 5, max: 1440, first: 45 },
  cost: { label: 'Cost (Claude only)', step: 1, min: 1, max: 100, first: 5 },
  usage: { label: 'Keep of the 5-hour limit', step: 5, min: 5, max: 90, first: 20 },
});
/** @typedef {'turns' | 'minutes' | 'cost' | 'usage'} LimitName */
/** @typedef {Partial<Record<LimitName, number>>} Limits */
/** The limits, by name. */
export const LIMIT = Object.freeze({ turns: 'turns', minutes: 'minutes', cost: 'cost', usage: 'usage' });
/** The limits' names, in the order they show. */
export const LIMIT_NAMES = Object.freeze(/** @type {LimitName[]} */ (Object.keys(LIMITS)));

/** The most of several issues or tasks worked on at the same time. */
export const AT_ONCE = Object.freeze({ min: 1, max: 4, usual: 2 });
/** The longest name a preset takes. */
export const PRESET_NAME_MOST = 40;

/**
 * @typedef {object} Setup
 * @property {AgentPick} by who does the work
 * @property {number} atOnce how many of several go at the same time
 * @property {PlanReviewer[]} reviewers
 * @property {boolean} oneIsEnough
 * @property {number} rounds
 * @property {boolean} tree in a worktree of its own
 * @property {string} base the branch it starts from; '' for the one checked out
 * @property {string} check
 * @property {string} finish one of FINISH
 * @property {Limits} limits
 * @property {string} run one of RUN
 * @property {string} allow one of ALLOW
 * @property {string} start one of START
 */

/** @typedef {{ id: string, name: string, setup: Setup }} Preset one the user saved */

/** @param {string} agent @param {string} [model] @param {string} [effort] @returns {AgentPick} */
export const pickOf = (agent, model = '', effort = '') => ({ agent, model, effort });

/** What a setup is with nothing saved. @returns {Setup} */
const plain = () => ({
  by: pickOf(AGENT_KIND.claude), atOnce: AT_ONCE.usual, reviewers: [], oneIsEnough: false,
  rounds: ROUNDS.usual, tree: true, base: '', check: '', finish: FINISH.leave, limits: {}, run: RUN.terminal, allow: ALLOW.ask, start: START.now,
});

/** @param {number} value @param {number} min @param {number} max */
export const within = (value, min, max) => Math.min(max, Math.max(min, value));

/** @template T @param {Readonly<Record<string, T>>} of @param {unknown} value @param {T} otherwise @returns {T} */
const oneOf = (of, value, otherwise) => Object.values(of).find(v => v === value) ?? otherwise;

/** @param {unknown} value @returns {AgentPick | null} */
function pickIn(value) {
  const { agent, model, effort, member } = /** @type {Partial<AgentPick>} */ (value ?? {});
  if (typeof agent !== 'string' || !agent) return null;
  const pick = pickOf(agent, String(model ?? ''), String(effort ?? ''));
  return typeof member === 'string' ? { ...pick, member } : pick;
}

/** @param {Limits | undefined} saved @returns {Limits} */
const limitsIn = saved => Object.fromEntries(LIMIT_NAMES.flatMap(name => {
  const value = Number(saved?.[name]);
  return value > 0 ? [[name, within(value, LIMITS[name].min, LIMITS[name].max)]] : [];
}));

/**
 * The builder and reviewers of a saved setup, as team members: the one each names, or, saved before there were members,
 * one running the same agent, model and effort. A builder with none is left unpicked (its member is ''), so the window
 * asks for one; a reviewer with none goes. Without members (not loaded yet) the agents stay as they were saved.
 * @param {Partial<Setup> | null | undefined} saved
 * @param {{ agents: readonly string[], reviewers: readonly string[], members?: readonly TeamMember[] }} there
 * @returns {Pick<Setup, 'by' | 'reviewers'>}
 */
function whoOf(saved, { agents, reviewers, members }) {
  const by = pickIn(saved?.by);
  const picks = (saved?.reviewers ?? []).flatMap(r => pickIn(r) ?? []);
  if (!members) {
    return { by: by && agents.includes(by.agent) ? by : pickOf(agents[0] ?? AGENT_KIND.claude), reviewers: picks.filter(r => reviewers.includes(r.agent)) };
  }
  const builders = membersFor(members, agents, TEAM_ROLE.builder);
  const builder = by ? memberOf(by, builders) : builders[0];
  const checkers = membersFor(members, reviewers, TEAM_ROLE.reviewer);
  return {
    by: builder ? pickOfMember(builder) : { ...(by ?? pickOf(agents[0] ?? AGENT_KIND.claude)), member: '' },
    reviewers: picks.flatMap(r => { const m = memberOf(r, checkers); return m ? [pickOfMember(m)] : []; }),
  };
}

/**
 * A setup that can run with the agents and members there are: the saved one where it still fits.
 * @param {Partial<Setup> | null | undefined} saved
 * @param {{ agents: readonly string[], reviewers: readonly string[], members?: readonly TeamMember[] }} there reviewers: the agents that can review
 * @returns {Setup}
 */
export function fitSetup(saved, there) {
  const start = plain();
  const text = (/** @type {unknown} */ value) => (typeof value === 'string' ? value : '');
  return {
    ...whoOf(saved, there),
    atOnce: within(Math.round(Number(saved?.atOnce) || start.atOnce), AT_ONCE.min, AT_ONCE.max),
    oneIsEnough: !!saved?.oneIsEnough,
    rounds: within(Math.round(Number(saved?.rounds) || start.rounds), ROUNDS.min, ROUNDS.max),
    tree: saved?.tree ?? start.tree, base: text(saved?.base), check: text(saved?.check),
    finish: oneOf(FINISH, saved?.finish, start.finish), limits: limitsIn(saved?.limits),
    run: oneOf(RUN, saved?.run, start.run), allow: oneOf(ALLOW, saved?.allow, start.allow), start: oneOf(START, saved?.start, start.start),
  };
}

/**
 * The setup a plan saved before the window stands for: its agents with their own models, where Implement always ran them (a
 * task in the checkout, an issue in a worktree).
 * @param {ImplementPlan} plan
 * @param {boolean} tree
 * @returns {Partial<Setup>}
 */
export const setupOfPlan = (plan, tree) => ({
  by: pickOf(plan.by, plan.model, plan.effort), reviewers: (plan.crew ?? plan.reviewers.map(kind => pickOf(kind))).map(r => ({ ...r })), rounds: plan.rounds, run: plan.run, tree,
});

/** The names of Termilly's own presets; the first is the list's plan. */
export const PRESET = Object.freeze({ list: 'list', quick: 'quick', careful: 'careful', night: 'night' });
export const PRESET_NAMES = Object.freeze({ [PRESET.list]: 'This list’s plan', [PRESET.quick]: 'Quick fix', [PRESET.careful]: 'Careful', [PRESET.night]: 'Overnight' });
/** What each of Termilly's presets changes in the list's plan. Who builds stays the list's: members are picked, not models. @type {Readonly<Record<string, Partial<Setup>>>} */
const CHANGES = Object.freeze({
  [PRESET.quick]: { reviewers: [], tree: false, limits: { turns: 20, minutes: 20 } },
  [PRESET.careful]: { rounds: 5, limits: { turns: 80, minutes: 120 } },
  [PRESET.night]: { run: RUN.silent, allow: ALLOW.all, start: START.reset, finish: FINISH.pr, limits: { turns: 150, minutes: 240, cost: 10 } },
});

/**
 * What a preset fills the window in with: one the user saved, or one of Termilly's over the list's plan.
 * @param {string} id
 * @param {Partial<Setup>} list the list's plan
 * @param {readonly Preset[]} mine
 * @returns {Partial<Setup>}
 */
export function presetSetup(id, list, mine) {
  const own = mine.find(preset => preset.id === id);
  return own ? own.setup : { ...list, ...CHANGES[id] };
}

/** Whether two setups are the same. @param {Setup} a @param {Setup} b */
export const sameSetup = (a, b) => JSON.stringify(inOrder(a)) === JSON.stringify(inOrder(b));

/** @param {any} value @returns {any} the same with its fields in one order, so two can be compared as text */
function inOrder(value) {
  if (Array.isArray(value)) return value.map(inOrder);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, inOrder(value[key])]));
}

/** Only what a setup is made of, whatever else the window keeps with it. @param {Setup} from @returns {Setup} */
export const setupIn = from => /** @type {Setup} */ (structuredClone(Object.fromEntries(Object.keys(plain()).map(key => [key, from[/** @type {keyof Setup} */ (key)]]))));

/**
 * To do's plan for a setup. The phone, schedules and a task's row read its first four fields; the rest is
 * only there when it says something.
 * @param {Setup} setup
 * @returns {ImplementPlan}
 */
export function planOfSetup(setup) {
  const { by, reviewers, run, allow, check, finish, base } = setup;
  /** @type {PlanMore} */
  const more = {
    ...(by.model ? { model: by.model } : {}), ...(by.effort ? { effort: by.effort } : {}), ...(by.member ? { member: by.member } : {}), ...(reviewers.length ? { crew: reviewers } : {}),
    ...(setup.oneIsEnough && reviewers.length > 1 ? { oneIsEnough: true } : {}), ...(allow !== ALLOW.ask ? { allow } : {}),
    ...(check.trim() ? { check: check.trim() } : {}), ...(finish !== FINISH.leave ? { finish } : {}), ...(base ? { base } : {}),
  };
  return { by: by.agent, reviewers: [...new Set(reviewers.map(r => r.agent))], rounds: setup.rounds, run, ...more };
}

/**
 * The saved form of a list's plan: To do's own four fields, as they were always kept, with the whole setup beside them.
 * @param {Setup} setup
 * @param {readonly string[]} installed
 * @returns {ImplementPlan & { setup: Setup }}
 */
export const savedPlan = (setup, installed) => ({ ...fitPlan({ ...planOfSetup(setup) }, installed), setup });

/** How many of several go at once: without worktrees they share one checkout, so one after another. @param {Setup} setup @param {number} count */
export const atOnceOf = (setup, count) => (setup.tree ? Math.min(setup.atOnce, count) : 1);

/**
 * What there is where the work goes, and what that leaves to pick.
 * @typedef {object} Where
 * @property {boolean} git a repository: without one there's no worktree and nothing to commit
 * @property {boolean} server an SSH host: one agent in a terminal there
 * @property {boolean} [gitHub] false once it's known the repository isn't on GitHub, or that gh can't be used
 * @property {boolean} resets whether it's known when the agent's limit resets
 */

/** What work outside a repository has none of. @type {Partial<Setup>} */
const NO_GIT = Object.freeze({ tree: false, finish: FINISH.leave });
/** What an SSH host has none of besides. @type {Partial<Setup>} */
const AWAY = Object.freeze({ ...NO_GIT, reviewers: [], run: RUN.terminal, check: '', limits: {} });

/**
 * The setup as it can run there: what a choice rules out goes back to the plain one.
 * @param {Setup} from
 * @param {Where} where
 * @returns {Setup}
 */
export function settle(from, { git, server, gitHub, resets }) {
  const setup = { ...from, ...(server ? AWAY : git ? {} : NO_GIT) };
  // In the checkout as it is, the user's own changes would be committed with them.
  if (!setup.tree) setup.finish = FINISH.leave;
  if (setup.finish === FINISH.pr && gitHub === false) setup.finish = FINISH.leave;
  // Nobody is there to ask when it runs silently.
  if (setup.run === RUN.silent && setup.allow === ALLOW.ask) setup.allow = ALLOW.edits;
  if (setup.start === START.reset && !resets) setup.start = START.night;
  return setup;
}
