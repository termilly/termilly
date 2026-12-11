// @ts-check
// The Custom view's picks (js/agentview.js): the kinds of line the user ticked in Settings › Appearance › Agents, for all
// agents and for each agent set apart. Which pick a step goes by, the picks an agent shows, and the changes Settings
// makes to them. Pure: picks in, picks out.

import { COMPACT_VERB, SETTING_VALUES } from './constants.js';

const { viewUnder } = SETTING_VALUES;

/** The kinds of line a view can leave out, as ViewPicks names them (your prompts and the final answer always show). */
export const PICK = Object.freeze({
  words: 'words', thinking: 'thinking', read: 'read', search: 'search', edit: 'edit', run: 'run', other: 'other', time: 'time', end: 'end',
});
/** @typedef {typeof PICK[keyof typeof PICK]} Pick */
/** What shows under a step, as ViewPicks names it. */
export const UNDER = 'under';
/** The picks that are steps. */
export const STEP_PICKS = Object.freeze([PICK.read, PICK.search, PICK.edit, PICK.run, PICK.other]);
/** The tab of the picks every agent shows, beside each agent's own (one of AGENT_KIND). */
export const ALL_AGENTS = 'all';

/** The pick each verb's steps go by; a verb not here is another tool. @type {Readonly<Record<string, Pick>>} */
const VERB_PICK = Object.freeze({
  [COMPACT_VERB.read]: PICK.read, [COMPACT_VERB.list]: PICK.read,
  [COMPACT_VERB.search]: PICK.search, [COMPACT_VERB.web]: PICK.search,
  [COMPACT_VERB.edit]: PICK.edit, [COMPACT_VERB.write]: PICK.edit,
  [COMPACT_VERB.run]: PICK.run, [COMPACT_VERB.test]: PICK.run,
});

/**
 * The pick a step goes by.
 * @param {{ verb?: string | null }} line
 * @returns {Pick}
 */
export const pickOfStep = line => VERB_PICK[line.verb ?? ''] ?? PICK.other;

/**
 * Picks with only these kinds on.
 * @param {readonly Pick[]} shown
 * @param {string} under one of SETTING_VALUES.viewUnder
 * @returns {Readonly<ViewPicks>}
 */
const picksOnly = (shown, under) => Object.freeze(/** @type {ViewPicks} */ ({ ...Object.fromEntries(Object.values(PICK).map(p => [p, shown.includes(p)])), [UNDER]: under }));

const SAID = Object.freeze([PICK.words, PICK.thinking]);
const AROUND = Object.freeze([PICK.time, PICK.end]);
const EVERY = Object.freeze(Object.values(PICK));

/** What Settings' "Start from" fills the ticks in with: what Minimal, Messages, Tools and Full show or showed. */
export const PRESETS = Object.freeze([
  { id: 'minimal', label: 'Minimal', picks: picksOnly(AROUND, viewUnder.none) },
  { id: 'messages', label: 'Messages', picks: picksOnly([...SAID, ...AROUND], viewUnder.none) },
  { id: 'tools', label: 'Tools', picks: picksOnly(EVERY, viewUnder.failed) },
  { id: 'full', label: 'Full', picks: picksOnly(EVERY, viewUnder.everything) },
]);

/** The picks the Custom view starts with (the host's ViewPicks starts the same): a line per step, as Tools showed. */
export const DEFAULT_PICKS = PRESETS[2].picks;

/**
 * The picks an agent's Custom view shows: its own when it is set apart, else the ones for all agents.
 * @param {CustomView | null | undefined} custom
 * @param {string | null | undefined} kind one of AGENT_KIND
 * @returns {Readonly<ViewPicks>}
 */
export const picksFor = (custom, kind) => custom?.agents?.[kind ?? ''] ?? custom?.all ?? DEFAULT_PICKS;

/**
 * Whether an agent has picks of its own.
 * @param {CustomView} custom
 * @param {string} kind
 */
export const isApart = (custom, kind) => !!custom.agents?.[kind];

/**
 * An agent set apart, starting from the picks for all agents, or back to following them.
 * @param {CustomView} custom
 * @param {string} kind
 * @param {boolean} apart
 * @returns {CustomView}
 */
export function setApart(custom, kind, apart) {
  const { [kind]: own, ...others } = custom.agents ?? {};
  return { ...custom, agents: apart ? { ...others, [kind]: own ?? custom.all } : others };
}

/**
 * A tab's picks replaced: the ones for all agents, or an agent's own.
 * @param {CustomView} custom
 * @param {string} tab ALL_AGENTS or an agent's kind
 * @param {ViewPicks} picks
 * @returns {CustomView}
 */
export const withPicks = (custom, tab, picks) => (tab === ALL_AGENTS ? { ...custom, all: { ...picks } } : { ...custom, agents: { ...custom.agents, [tab]: { ...picks } } });

/**
 * One pick of a tab changed.
 * @param {CustomView} custom
 * @param {string} tab ALL_AGENTS or an agent's kind
 * @param {Pick | typeof UNDER} pick
 * @param {boolean | string} value
 * @returns {CustomView}
 */
export const withPick = (custom, tab, pick, value) => withPicks(custom, tab, { ...picksFor(custom, tab === ALL_AGENTS ? null : tab), [pick]: value });
