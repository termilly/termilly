// @ts-check
// Tests for what Implement's window sets up (src/Termilly.Desktop/wwwroot/js/implementsetup.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  settle, fitSetup, setupOfPlan, presetSetup, sameSetup, setupIn, planOfSetup, savedPlan, pickOf, needsTeam, isEach, atOnceOf, PRESET, SPLIT, AS, START,
} = await import('../../src/Termilly.Desktop/wwwroot/js/implementsetup.js');
const { fitPlan } = await import('../../src/Termilly.Desktop/wwwroot/js/todoplan.js');

const THERE = { agents: ['claude', 'codex'], reviewers: ['claude', 'codex'], teams: ['full'] };
const fit = (/** @type {any} */ saved) => fitSetup(saved, THERE);

test('with nothing saved there are no limits and nobody reviews', () => {
  const setup = fit(null);
  assert.deepEqual(setup.limits, {});
  assert.deepEqual(setup.reviewers, []);
  assert.deepEqual([setup.by, setup.split, setup.start, setup.tree], [pickOf('claude'), SPLIT.one, START.now, true]);
});

test('what’s gone or makes no sense gives way', () => {
  const setup = fit({ by: pickOf('copilot', 'x', 'high'), team: 'gone', split: 'half', atOnce: 99, rounds: 0, reviewers: [pickOf('copilot'), { ...pickOf('codex'), focus: 'Nothing known' }], limits: { turns: 5000, minutes: -1, other: 3 } });
  assert.deepEqual(setup.by, pickOf('claude'));
  assert.deepEqual([setup.team, setup.split, setup.atOnce, setup.rounds], ['', SPLIT.one, 4, 3]);
  assert.deepEqual(setup.reviewers, [{ ...pickOf('codex'), focus: '' }]);
  assert.deepEqual(setup.limits, { turns: 995 });
});

test('a plan saved before the window opens as it ran: same agents, in the checkout', () => {
  const setup = fit(setupOfPlan({ by: 'codex', reviewers: ['claude'], rounds: 2, run: 'silent' }, false));
  assert.deepEqual([setup.by, setup.reviewers.map(r => r.agent), setup.rounds, setup.run, setup.tree], [pickOf('codex'), ['claude'], 2, 'silent', false]);
  assert.deepEqual(planOfSetup(setup).reviewers, ['claude']);
});

test('presets change the list’s plan, the user’s own replace it', () => {
  const list = fit({ by: pickOf('codex'), check: 'npm test' });
  const quick = fit(presetSetup(PRESET.quick, list, []));
  assert.deepEqual([quick.by, quick.tree, quick.limits, quick.check], [pickOf('claude', 'sonnet', 'medium'), false, { turns: 20, minutes: 20 }, 'npm test']);
  assert.equal(fit(presetSetup(PRESET.night, list, [])).start, START.reset);
  const mine = { id: 'own1', name: 'Mine', setup: fit({ rounds: 5 }) };
  assert.equal(fit(presetSetup('own1', list, [mine])).rounds, 5);
  assert.ok(sameSetup(fit(presetSetup(PRESET.list, list, [mine])), list));
  assert.equal(sameSetup(quick, list), false);
});

test('two setups are the same whatever order their fields are in', () => {
  const setup = fit({ limits: { turns: 20, cost: 5 } });
  assert.ok(sameSetup(setup, { ...setup, limits: { cost: 5, turns: 20 } }));
  assert.deepEqual(setupIn(/** @type {any} */ ({ ...setup, note: 'mine', items: [] })), setup);
});

test('a setup’s plan says only what differs from how Implement always ran', () => {
  assert.deepEqual(planOfSetup(fit(null)), { by: 'claude', reviewers: [], rounds: 3, run: 'terminal' });
  const plan = planOfSetup(fit({ by: pickOf('claude', 'opus', 'max'), reviewers: [pickOf('claude', 'sonnet'), pickOf('claude')], oneIsEnough: true, allow: 'edits', check: ' npm test ', finish: 'pr', base: 'develop' }));
  assert.deepEqual([plan.model, plan.effort, plan.reviewers, plan.crew?.length, plan.oneIsEnough, plan.allow, plan.check, plan.finish, plan.base],
    ['opus', 'max', ['claude'], 2, true, 'edits', 'npm test', 'pr', 'develop']);
});

test('a saved plan still reads as one from before, for the phone and schedules', () => {
  const kept = savedPlan(fit({ by: pickOf('claude', 'opus'), reviewers: [pickOf('codex'), pickOf('claude', 'sonnet')], run: 'silent' }), ['claude', 'codex']);
  assert.deepEqual(fitPlan(kept, ['claude', 'codex']), { by: 'claude', reviewers: ['codex'], rounds: 3, run: 'silent' });
  assert.equal(kept.setup.reviewers.length, 2);
});

test('teams’ engine does what’s split, a team’s, and several as one job', () => {
  const one = fit(null);
  assert.equal(needsTeam(one, 1), false);
  assert.equal(needsTeam(one, 3), false);
  assert.equal(needsTeam({ ...one, as: AS.one }, 3), true);
  assert.equal(needsTeam({ ...one, as: AS.one }, 1), false);
  assert.equal(needsTeam({ ...one, split: SPLIT.auto }, 1), true);
  assert.equal(needsTeam({ ...one, team: 'full' }, 1), true);
});

test('several share a checkout one after another, and go together in worktrees', () => {
  const one = fit({ atOnce: 3 });
  assert.equal(isEach(one, true), true);
  assert.equal(atOnceOf(one, 4), 3);
  assert.equal(atOnceOf(one, 2), 2);
  assert.equal(atOnceOf({ ...one, tree: false }, 4), 1);
});

const HERE = { git: true, server: false, many: false, resets: true };

test('what can’t be done where the work goes gives way', () => {
  const full = fit({ team: 'full', split: SPLIT.auto, reviewers: [pickOf('codex')], finish: 'pr', run: 'silent', check: 'npm test' });
  const plain = settle(full, { ...HERE, git: false });
  assert.deepEqual([plain.tree, plain.team, plain.split, plain.finish, plain.reviewers.length], [false, '', SPLIT.one, 'leave', 1]);
  const away = settle(full, { ...HERE, server: true });
  assert.deepEqual([away.reviewers, away.run, away.check, away.tree], [[], 'terminal', '', false]);
});

test('a pull request needs GitHub and a branch of its own', () => {
  const setup = fit({ finish: 'pr' });
  assert.equal(settle(setup, HERE).finish, 'pr', 'not known yet: it stays');
  assert.equal(settle(setup, { ...HERE, gitHub: false }).finish, 'leave');
  assert.equal(settle({ ...setup, tree: false }, HERE).finish, 'leave');
});

test('silently, nobody can be asked; an unknown reset is tonight; several on their own have no subtasks of yours', () => {
  const setup = fit({ run: 'silent', start: START.reset, split: SPLIT.mine });
  assert.equal(settle(setup, HERE).allow, 'edits');
  assert.equal(settle(setup, HERE).start, START.reset);
  assert.equal(settle(setup, { ...HERE, resets: false }).start, START.night);
  assert.equal(settle(setup, HERE).split, SPLIT.mine);
  assert.equal(settle(setup, { ...HERE, many: true }).split, SPLIT.one);
});
