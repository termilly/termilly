// @ts-check
// Tests for the team run Implement's window starts (src/Termilly.Desktop/wwwroot/js/implementteam.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { teamStartOf, reviewersOf, leadPick, splitsWork } = await import('../../src/Termilly.Desktop/wwwroot/js/implementteam.js');
const { fitSetup, pickOf, SPLIT, WHEN } = await import('../../src/Termilly.Desktop/wwwroot/js/implementsetup.js');

const AGENTS = ['claude', 'codex'];
const fit = (/** @type {any} */ saved) => fitSetup(saved, { agents: AGENTS, reviewers: AGENTS, teams: ['full'] });
const roles = (/** @type {any} */ start) => start.team.members.map((/** @type {any} */ m) => [m.role, m.agent, m.specialist?.name ?? '']);
const FULL = /** @type {any} */ ({
  id: 'full', name: 'Full team', asks: { plan: true, land: true, goal: true }, buildersAtOnce: 3, costLimit: 20, sleepAfterMinutes: 60,
  members: [{ role: 'orchestrator', agent: 'claude', model: 'opus', starts: 'run' }, { role: 'builder', agent: 'claude', model: 'sonnet', starts: 'task' },
    { role: 'reviewer', agent: 'codex', model: 'gpt', starts: 'commit', instructions: 'Ours' }, { role: 'reviewer', agent: 'claude', model: '', starts: 'commit', instructions: 'x', specialist: { name: 'Security' } }],
});

test('work the agent splits has someone to plan it, and asks for the plan only when told to', () => {
  const start = teamStartOf(fit({ split: SPLIT.auto, by: pickOf('claude', 'opus', 'max') }), [], { name: 'Claude Code' });
  assert.deepEqual(roles(start), [['orchestrator', 'claude', ''], ['builder', 'claude', '']]);
  assert.deepEqual([start.team.asks, start.team.members[0].effort, start.plan], [{ plan: true, land: false, goal: true }, 'max', undefined]);
  assert.equal(teamStartOf(fit({ split: SPLIT.auto, approval: false }), [], { name: 'x' }).team.asks.plan, false);
});

test('the user’s subtasks are the plan, one with another agent done by a member of its own', () => {
  const start = teamStartOf(fit({ split: SPLIT.mine }), [{ title: 'One', by: pickOf('claude') }, { title: 'Two', by: pickOf('codex', 'gpt') }], { name: 'x' });
  assert.deepEqual(roles(start), [['builder', 'claude', ''], ['builder', 'codex', 'Subtask 2']]);
  assert.deepEqual(start.plan?.map(step => [step.title, step.who]), [['One', null], ['Two', 'Subtask 2']]);
  assert.equal(start.team.asks.plan, false);
  assert.ok(start.team.members[1].instructions);
});

test('the first reviewer is the Reviewer, each other and each with a focus has a name of its own', () => {
  const start = teamStartOf(fit({ split: SPLIT.auto, rounds: 2, oneIsEnough: true, when: WHEN.end, reviewers: [pickOf('codex'), { ...pickOf('claude'), focus: 'Tests' }, { ...pickOf('codex'), focus: 'Tests' }] }), [], { name: 'x' });
  assert.deepEqual(roles(start).slice(2), [['reviewer', 'codex', ''], ['reviewer', 'claude', 'Tests reviewer 2'], ['reviewer', 'codex', 'Tests reviewer 3']]);
  assert.equal(start.team.members[3].specialist?.everyTask, true);
  assert.deepEqual(start.team.reviews, { oneIsEnough: true, atEnd: true, mostRounds: 2 });
});

test('a team picked keeps its members, with the window’s lead and reviewers', () => {
  assert.deepEqual([leadPick(FULL), reviewersOf(FULL), splitsWork(FULL)], [pickOf('claude', 'opus'), [{ ...pickOf('codex', 'gpt'), focus: '' }], true]);
  const start = teamStartOf(fit({ team: 'full', split: SPLIT.one, by: pickOf('codex', 'gpt'), reviewers: reviewersOf(FULL) }), [], { name: 'x', team: FULL });
  assert.deepEqual(roles(start), [['orchestrator', 'codex', ''], ['builder', 'claude', ''], ['reviewer', 'claude', 'Security'], ['reviewer', 'codex', '']]);
  assert.deepEqual([start.teamId, start.team.costLimit, start.team.members[3].instructions], ['full', 20, 'Ours']);
  assert.match(start.goalToo, /one task/);
  assert.deepEqual(FULL.members[0].agent, 'claude', 'the saved team is untouched');
  assert.equal(teamStartOf(fit({ team: 'full', split: SPLIT.mine }), [{ title: 'One' }, { title: 'Two' }], { name: 'x', team: FULL }).goalToo, 'Split it into these tasks:\n1. One\n2. Two');
});
