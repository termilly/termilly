// @ts-check
// What Implement starts with and how it starts, with its window (js/implementwindow.js) or without one, by a prompt alone:
// what's picked with a list's plan, what's missing before it can start, and the job it becomes (js/implementjobs.js).

import { PAGE } from './protocol.js';
import { state } from './store.js';
import { showToast, TOAST } from './toasts.js';
import { askGitHub, gitHubOf } from './github.js';
import { agentKind } from './agentkinds.js';
import { planLimits } from './plan.js';
import { timeOf } from './teamactivity.js';
import { agentsFor, crewAt, planSavedFor } from './todoactions.js';
import { attach, takeOff } from './todofiles.js';
import { findTask } from './todo.js';
import { ALLOW, GETS, IMPLEMENT_WITH, RUN, fitPlan } from './todoplan.js';
import { LIMIT, LIMIT_NAMES, PRESET, START, fitSetup, presetSetup, settle, setupIn, setupOfPlan } from './implementsetup.js';
import { countWords } from './implementwords.js';
import { teams } from './teamstate.js';
import { afterReset, isTonight, nightAt } from './implementqueue.js';
import { gone } from './implementsource.js';
import { startJob } from './implementjobs.js';
import { addIssueTask } from './issueimplement.js';

/** @typedef {import('./implementwords.js').Draft} Draft */
/** @typedef {import('./implementsource.js').Source} Source */
/** @typedef {import('./implementsource.js').SourceItem} SourceItem */
/** @typedef {import('./implementsetup.js').Setup} Setup */
/** @typedef {import('./implementsetup.js').AgentPick} AgentPick */
/** @typedef {import('./implementsetup.js').LimitName} LimitName */

/** What an issue's comments are attached to its task as. */
const COMMENTS_FILE = 'comments.md';

/** @param {number} at */
const clock = at => timeOf(new Date(at).toISOString());
/** Whether an agent says what a limit counts, run that way. @type {Partial<Record<LimitName, (agent: string, run: string) => boolean>>} */
const SAYS = {
  [LIMIT.cost]: agent => !!agentKind(agent).usage?.statusLine,
  [LIMIT.turns]: (agent, run) => run === RUN.silent || !agentKind(agent).usage?.uncounted,
};
/**
 * The first of these agents a limit couldn't stop, as it doesn't say what the limit counts. The one on the cost counts Claude's
 * alone, as it says, so it holds while any of them says it.
 * @param {LimitName} name
 * @param {readonly { agent: string }[]} picks
 * @param {string} run
 */
function silentOn(name, picks, run) {
  const says = (/** @type {{ agent: string }} */ pick) => SAYS[name]?.(pick.agent, run) ?? true;
  return name === LIMIT.cost && picks.some(says) ? undefined : picks.find(pick => !says(pick))?.agent;
}
/** @param {string} word */
const capital = word => word.charAt(0).toUpperCase() + word.slice(1);
/**
 * What can be picked where the work goes: the agents, those that can review, and the team members once they're loaded.
 * @param {Source} source
 */
export const there = source => ({ agents: agentsFor(source.ref), reviewers: crewAt(source.ref), ...(teams.loaded ? { members: teams.members } : {}) });

/** When the 5-hour limit of an agent here lets it start again; null when that isn't known. @param {AgentPick} by */
export const resetAt = by => afterReset(planLimits(by.agent, null)?.fiveHour?.resetsAt, Date.now());

/** An issue's comments as the file its agent reads. @param {import('./github.js').Issue} issue */
const commentsText = issue => issue.comments.map(c => `## ${c.author}, ${c.createdAt}\n\n${c.body.trim()}\n`).join('\n');

/**
 * What a list starts with: the setup it was saved with, else the plan it had before there was a window.
 * @param {Source} source
 * @returns {Partial<Setup>}
 */
function listSetup(source) {
  const saved = planSavedFor(source.ref);
  if (!saved) return {};
  if ('setup' in saved && saved.setup) return /** @type {Setup} */ (saved.setup);
  const setup = setupOfPlan(fitPlan(saved, agentsFor(source.ref)), !!source.issues);
  // The setting for all silent runs is what such a plan ran with.
  return setup.run === RUN.silent && state.todo.allowAll ? { ...setup, allow: ALLOW.all } : setup;
}

/** What there is where the work goes. @param {AgentPick} by @param {Source} source */
export const whereOf = (by, source) => ({ git: source.git, server: !!source.server, gitHub: source.gitHub, resets: resetAt(by) !== null });

/** A preset's setup, as it can run there. @param {Source} source @param {string} id */
export function presetNow(source, id) {
  const setup = fitSetup(presetSetup(id, listSetup(source), state.todo.presets ?? []), there(source));
  // A preset's limit that couldn't stop its agents would only say it does.
  setup.limits = { ...setup.limits };
  for (const name of LIMIT_NAMES) if (silentOn(name, [setup.by, ...setup.reviewers], setup.run)) delete setup.limits[name];
  return settle(setup, whereOf(setup.by, source));
}

/** What's picked, with the list's plan. @param {Source} source @returns {Draft} */
export const newDraft = source => ({
  source, items: [...source.items], preset: PRESET.list, setup: presetNow(source, PRESET.list), note: '',
  branch: source.items[0].branch, gets: new Set(source.gets.map(([key]) => key)),
});

/** When it starts, in words. @param {string} start @param {AgentPick} by */
export const startWords = (start, by) => (start === START.reset ? clock(resetAt(by) ?? Date.now()) : `${isTonight(Date.now()) ? 'Tonight' : 'Tomorrow'} at ${clock(nightAt(Date.now()))}`);

/** The first agent set up that doesn't say what a limit counts, so it couldn't stop it. @param {Draft} draft @param {LimitName} name */
export const silentIn = ({ setup, items }, name) => silentOn(name, [setup.by, ...setup.reviewers, ...items.flatMap(item => item.by ?? [])], setup.run);

/** What's missing before it can start; '' when nothing is. @param {Draft} draft */
export function missingIn(draft) {
  const { setup, source, items, branch } = draft;
  if (setup.by.member === '') return 'Pick a builder';
  if (setup.tree && !source.many && !branch.trim()) return 'Enter a branch name';
  for (const name of LIMIT_NAMES.filter(limit => setup.limits[limit])) {
    const agent = silentIn(draft, name);
    if (agent) return `${agentKind(agent).name} doesn’t report its ${name}. Remove that limit`;
  }
  return items.length === 1 ? gone(items[0]) : '';
}

/**
 * Starts it, or keeps it until its time, which it says: what's scheduled shows nowhere else at once.
 * @param {Draft} draft
 * @returns {Promise<string>} why it couldn't start; '' when it's under way
 */
export async function startDraft(draft) {
  const why = await startJob(await jobOf(draft));
  if (why) return capital(why);
  const { setup, source, items } = draft;
  if (setup.start !== START.now) {
    const when = startWords(setup.start, setup.by);
    showToast({ text: `${countWords(source, items.length)} ${items.length === 1 ? 'starts' : 'start'} ${setup.start === START.reset ? `at ${when}` : when.toLowerCase()}`, state: TOAST.done });
  }
  return '';
}

/** The job Start hands on: issues are To do tasks from here. @param {Draft} draft */
async function jobOf(draft) {
  const { source, setup, note, gets, branch } = draft;
  const tasks = await Promise.all(draft.items.map(item => taskOf(draft, item)));
  return {
    ref: source.ref, setup: setupIn(setup), note,
    items: draft.items.map((item, i) => ({ task: tasks[i], branch: source.many ? item.branch : branch.trim(), state: 'waiting', ...(item.line === undefined ? {} : { line: item.line, step: item.title }), ...(item.by ? { by: item.by } : {}) })),
    // An issue's comments are a file of its task. A task's agent gets all there is by then, unless something was unticked.
    gets: source.issues || (gets.size === source.gets.length && draft.items[0].line === undefined) ? null : [...gets], folder: source.folder, root: source.git ? source.folder : '',
    startAt: setup.start === START.now ? null : (setup.start === START.reset ? resetAt(setup.by) : null) ?? nightAt(Date.now()),
  };
}

/** The To do task of one of those picked: an issue is read in full and added, with its comments. @param {Draft} draft @param {SourceItem} item */
async function taskOf({ source, gets }, item) {
  if (!source.issues || item.number === undefined) return /** @type {string} */ (item.task);
  /** @type {import('./github.js').Issue} */
  const issue = await askGitHub(PAGE.githubIssue, { root: source.issues.root, number: item.number });
  const { task } = addIssueTask(issue, source.issues, { quiet: true });
  if (findTask(task.id)?.task.files?.some(file => file.name === COMMENTS_FILE)) takeOff(task.id, [COMMENTS_FILE]);
  if (gets.has(GETS.more) && issue.comments.length) await attach(task.id, { text: { name: COMMENTS_FILE, text: commentsText(issue) } }, { unsaid: true });
  return task.id;
}

/** Whether To do starts a task by a prompt alone, without Implement's window. */
export const implementsByPrompt = () => state.todo.implementWith === IMPLEMENT_WITH.prompt;

/**
 * Starts what's picked at once, with the list's plan and no window.
 * @param {Source} source
 * @returns {Promise<boolean | null>} null: it couldn’t start; false: something has to be picked first, so its window is needed
 */
export async function startByPrompt(source) {
  if (!teams.loaded) return false; // who builds isn't known yet
  // Whether a pull request can be made: the window asks while it's open.
  if (source.git && source.gitHub === undefined) source.gitHub = (await gitHubOf(source.folder)).available;
  const draft = newDraft(source);
  if (missingIn(draft)) return false;
  const why = await startDraft(draft).catch(e => /** @type {Error} */ (e).message);
  if (why) showToast({ text: notStarted(why), state: TOAST.failed });
  return !why || null;
}

/** @param {string} why */
export const notStarted = why => `Implement didn’t start: ${why}`;
