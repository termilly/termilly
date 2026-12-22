// @ts-check
// The team run Implement's window starts (js/implementjobs.js) for work that's split, a team's, or several as one job: a team
// made for the run from the window's agents, or the team picked with the window's lead and reviewers, and the subtasks that
// are already known. Pure (tests/js/implementteam.test.mjs); the host checks and runs it (Teams/TeamEngine.cs).

import { TEAM_ROLE, TEAM_STARTS } from './constants.js';
import { ALLOW } from './todoplan.js';
import { SPLIT, WHEN, pickOf } from './implementsetup.js';

/** @typedef {import('./implementsetup.js').Setup} Setup */
/** @typedef {import('./implementsetup.js').AgentPick} AgentPick */
/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */
/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {import('./implementsetup.js').Part} Part */

/** How long a member may have nothing to do before its terminal sleeps. */
const SLEEP_MINUTES = 60;
/** What a subtask's own agent is told besides its task: a member of its own needs words of its own. */
const PART_ASK = 'Do the task you are given, and nothing outside it.';
const REVIEW_ASK = 'Review the whole change: bugs, things left out, things broken.';

/** @param {AgentPick} a @param {AgentPick} b */
const samePick = (a, b) => a.agent === b.agent && a.model === b.model && a.effort === b.effort;

/** @param {string} role @param {string} starts @param {AgentPick} pick @returns {TeamMemberSpec} */
const member = (role, starts, pick) => ({ role, starts, agent: pick.agent, model: pick.model, effort: pick.effort });

/** The team's reviewer everyone has: not one with a name and work of its own. @param {TeamMemberSpec} m */
const isPlainReviewer = m => m.role === TEAM_ROLE.reviewer && !m.specialist;

/** The reviewers a team starts the window with. @param {TeamDefinition} team @returns {PlanReviewer[]} */
export const reviewersOf = team => team.members.filter(isPlainReviewer).map(m => ({ ...pickOf(m.agent, m.model, m.effort ?? ''), focus: '' }));

/** A team's lead: its Orchestrator, else its first member. @param {TeamDefinition} team */
const leadOf = team => team.members.find(m => m.role === TEAM_ROLE.orchestrator) ?? team.members[0];

/** @param {TeamDefinition} team @returns {AgentPick} */
export function leadPick(team) {
  const lead = leadOf(team);
  return pickOf(lead.agent, lead.model, lead.effort ?? '');
}

/** Whether a team splits its work itself: someone in it plans. @param {TeamDefinition | undefined} team */
export const splitsWork = team => !!team?.members.some(m => m.role === TEAM_ROLE.orchestrator);

/**
 * The window's reviewers as members: the first, looking at everything, is the team's Reviewer; each other one is a reviewer with a
 * name of its own, on every task.
 * @param {readonly PlanReviewer[]} reviewers
 * @param {TeamMemberSpec} [own] the team's own Reviewer, whose instructions stay
 * @returns {TeamMemberSpec[]}
 */
function reviewMembers(reviewers, own) {
  return reviewers.map((r, i) => {
    const plain = member(TEAM_ROLE.reviewer, TEAM_STARTS.perCommit, r);
    if (!i && !r.focus) return { ...own, ...plain };
    const ask = r.focus ? `${REVIEW_ASK} Look first at this: ${r.focus.toLowerCase()}.` : REVIEW_ASK;
    return { ...plain, instructions: ask, specialist: { name: `${r.focus || 'General'} reviewer ${i + 1}`, everyTask: true } };
  });
}

/** What the run calls the member that does a subtask with an agent of its own. @param {number} i */
const partName = i => `Subtask ${i + 1}`;

/**
 * The team made for a run of one agent: someone to plan when it splits the work, builders, and for each subtask with another
 * agent a member of its own.
 * @param {Setup} setup
 * @param {readonly Part[]} parts
 * @returns {TeamMemberSpec[]}
 */
function ownMembers(setup, parts) {
  const { by } = setup;
  const others = parts.flatMap((part, i) => (part.by && !samePick(part.by, by)
    ? [{ ...member(TEAM_ROLE.builder, TEAM_STARTS.perTask, part.by), instructions: PART_ASK, specialist: { name: partName(i) } }] : []));
  return [
    ...(setup.split === SPLIT.auto ? [member(TEAM_ROLE.orchestrator, TEAM_STARTS.everyRun, by)] : []),
    member(TEAM_ROLE.builder, TEAM_STARTS.perTask, by), ...others, ...reviewMembers(setup.reviewers),
  ];
}

/**
 * The team picked, led by the window's agent and with its reviewers; its other members stay as they are.
 * @param {Setup} setup
 * @param {TeamDefinition} team
 * @returns {TeamMemberSpec[]}
 */
function pickedMembers(setup, team) {
  const lead = leadOf(team);
  const { agent, model, effort } = setup.by;
  const own = team.members.find(isPlainReviewer);
  const rest = team.members.filter(m => !isPlainReviewer(m) || m === lead).map(m => (m === lead ? { ...m, agent, model, effort } : m));
  return [...rest, ...reviewMembers(setup.reviewers, own)];
}

/**
 * What a team picked is told of how to split it: that's its lead's to do.
 * @param {Setup} setup
 * @param {readonly Part[]} parts
 */
function splitWords({ split }, parts) {
  if (split === SPLIT.one) return 'Plan it as one task: don’t split it.';
  if (split === SPLIT.auto || !parts.length) return '';
  return ['Split it into these tasks:', ...parts.map((part, i) => `${i + 1}. ${part.title}`)].join('\n');
}

/**
 * What a run is started with besides its goal, folder and tasks (js/teamstate.js startRun).
 * @param {Setup} setup
 * @param {readonly Part[]} parts the subtasks the user named, or each of several as one job; used only when split so
 * @param {{ name: string, team?: TeamDefinition }} how name: what a team made for it is called; team: the one picked
 * @returns {{ teamId: string, team: TeamDefinition, plan?: import('./teamstate.js').PlannedStep[], goalToo: string, allowEverything: boolean, allowEdits: boolean }}
 */
export function teamStartOf(setup, parts, { name, team }) {
  const mine = setup.split === SPLIT.mine ? parts : [];
  const base = team ?? { id: '', name, costLimit: 0, sleepAfterMinutes: SLEEP_MINUTES };
  const plans = team ? splitsWork(team) : setup.split === SPLIT.auto;
  return {
    teamId: base.id,
    team: {
      ...base, members: team ? pickedMembers(setup, team) : ownMembers(setup, mine),
      // What it finishes goes into its own branch by itself; whether the goal is reached stays the user's to say.
      asks: { plan: plans && setup.approval, land: false, goal: true }, buildersAtOnce: setup.atOnce,
      reviews: { oneIsEnough: setup.oneIsEnough, atEnd: setup.when === WHEN.end, mostRounds: setup.reviewers.length ? setup.rounds : 0 },
    },
    ...(!team && mine.length ? { plan: mine.map((part, i) => ({ title: part.title, details: part.details ?? '', who: part.by && !samePick(part.by, setup.by) ? partName(i) : null })) } : {}),
    goalToo: team && plans ? splitWords(setup, mine) : '',
    allowEverything: setup.allow === ALLOW.all, allowEdits: setup.allow === ALLOW.edits,
  };
}
