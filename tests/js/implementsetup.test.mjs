// @ts-check
// Tests for what Implement's window sets up (src/Termilly.Desktop/wwwroot/js/implementsetup.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  settle, fitSetup, setupOfPlan, presetSetup, sameSetup, setupIn, planOfSetup, savedPlan, pickOf, atOnceOf, PRESET, START,
} = await import('../../src/Termilly.Desktop/wwwroot/js/implementsetup.js');
const { fitPlan } = await import('../../src/Termilly.Desktop/wwwroot/js/todoplan.js');

const THERE = { agents: ['claude', 'codex'], reviewers: ['claude', 'codex'] };
const fit = (/** @type {any} */ saved) => fitSetup(saved, THERE);

test('with nothing saved there are no limits and nobody reviews', () => {
  const setup = fit(null);
  assert.deepEqual(setup.limits, {});
  assert.deepEqual(setup.reviewers, []);
  assert.deepEqual([setup.by, setup.start, setup.tree], [pickOf('claude'), START.now, true]);
});

test('what’s gone or makes no sense gives way', () => {
  const setup = fit({ by: pickOf('copilot', 'x', 'high'), atOnce: 99, rounds: 0, reviewers: [pickOf('copilot'), { ...pickOf('codex'), focus: 'Nothing known' }], limits: { turns: 5000, minutes: -1, other: 3 } });
  assert.deepEqual(setup.by, pickOf('claude'));
  assert.deepEqual([setup.atOnce, setup.rounds], [4, 3]);
  assert.deepEqual(setup.reviewers, [pickOf('codex')]);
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
  assert.deepEqual([quick.by, quick.tree, quick.limits, quick.check], [pickOf('codex'), false, { turns: 20, minutes: 20 }, 'npm test']);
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

test('a preset saved with a team or split work opens without them', () => {
  const setup = fit({ team: 'full', split: 'auto', approval: false, as: 'one', when: 'end', rounds: 5 });
  assert.deepEqual(Object.keys(setup).sort(), Object.keys(fit(null)).sort());
  assert.equal(setup.rounds, 5);
});

test('several share a checkout one after another, and go together in worktrees', () => {
  const one = fit({ atOnce: 3 });
  assert.equal(atOnceOf(one, 4), 3);
  assert.equal(atOnceOf(one, 2), 2);
  assert.equal(atOnceOf({ ...one, tree: false }, 4), 1);
});

const HERE = { git: true, server: false, resets: true };

test('what can’t be done where the work goes gives way', () => {
  const full = fit({ reviewers: [pickOf('codex')], finish: 'pr', run: 'silent', check: 'npm test' });
  const plain = settle(full, { ...HERE, git: false });
  assert.deepEqual([plain.tree, plain.finish, plain.reviewers.length], [false, 'leave', 1]);
  const away = settle(full, { ...HERE, server: true });
  assert.deepEqual([away.reviewers, away.run, away.check, away.tree], [[], 'terminal', '', false]);
});

test('a pull request needs GitHub and a branch of its own', () => {
  const setup = fit({ finish: 'pr' });
  assert.equal(settle(setup, HERE).finish, 'pr', 'not known yet: it stays');
  assert.equal(settle(setup, { ...HERE, gitHub: false }).finish, 'leave');
  assert.equal(settle({ ...setup, tree: false }, HERE).finish, 'leave');
});

test('silently, nobody can be asked; an unknown reset is tonight', () => {
  const setup = fit({ run: 'silent', start: START.reset });
  assert.equal(settle(setup, HERE).allow, 'edits');
  assert.equal(settle(setup, HERE).start, START.reset);
  assert.equal(settle(setup, { ...HERE, resets: false }).start, START.night);
});

const MEMBERS = [
  { id: 'm1', name: 'Builder', role: 'builder', agent: 'claude', model: 'opus', effort: 'high', starts: 'perTask' },
  { id: 'm2', name: 'Reviewer', role: 'reviewer', agent: 'codex', model: '', effort: '', starts: 'perCommit' },
  { id: 'm3', name: 'Fast builder', role: 'builder', agent: 'claude', model: 'sonnet', effort: '', starts: 'perTask' },
];
/** @param {any} saved */
const fitMembers = saved => fitSetup(saved, { agents: ['claude', 'codex'], reviewers: ['claude', 'codex'], members: MEMBERS });

test('the builder and reviewers are team members: named, else matched by agent, model and effort', () => {
  assert.deepEqual(fitMembers(null).by, { agent: 'claude', model: 'opus', effort: 'high', member: 'm1' }, 'the first builder');
  assert.equal(fitMembers({ by: { ...pickOf('claude', 'sonnet'), member: 'm3' } }).by.member, 'm3');
  assert.equal(fitMembers({ by: pickOf('claude', 'sonnet') }).by.member, 'm3', 'saved before there were members');
  assert.deepEqual(fitMembers({ by: pickOf('claude'), reviewers: [pickOf('codex'), pickOf('copilot')] }).reviewers, [{ agent: 'codex', model: '', effort: '', member: 'm2' }]);
});

test('a builder that is no member is left for the user to pick, and the plan names the member', () => {
  assert.equal(fitMembers({ by: { ...pickOf('claude'), member: 'gone' } }).by.member, '');
  assert.equal(fitMembers({ by: pickOf('codex', 'x') }).by.member, '');
  assert.equal(planOfSetup(fitMembers(null)).member, 'm1');
});
