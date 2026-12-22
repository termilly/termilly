// @ts-check
// Tests for Implement's team members (src/Termilly.Desktop/wwwroot/js/implementmembers.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { membersFor, memberOf, rulesOf, withRules, pickOfMember } = await import('../../src/Termilly.Desktop/wwwroot/js/implementmembers.js');

const member = (/** @type {any} */ more) => ({ id: 'm', name: 'M', role: 'builder', agent: 'claude', model: '', effort: '', starts: 'perTask', ...more });
const A = member({ id: 'a', name: 'A', role: 'reviewer', agent: 'codex' });
const B = member({ id: 'b', name: 'B', model: 'opus', effort: 'high', instructions: 'Small commits' });
const C = member({ id: 'c', name: 'C', agent: 'copilot' });
const ROLES = /** @type {any} */ ([{ role: 'reviewer', current: { text: 'Review well' } }]);

test('only members whose agent is there, those doing the job first', () => {
  assert.deepEqual(membersFor([A, B, C], ['claude', 'codex'], 'builder').map(m => m.id), ['b', 'a']);
  assert.deepEqual(membersFor([A, B, C], ['claude', 'codex'], 'reviewer').map(m => m.id), ['a', 'b']);
});

test('a pick is the member it names, else one with the same agent, model and effort', () => {
  assert.equal(memberOf({ member: 'b' }, [A, B]), B);
  assert.equal(memberOf({ member: 'gone', agent: 'claude', model: 'opus', effort: 'high' }, [A, B]), null);
  assert.equal(memberOf({ agent: 'claude', model: 'opus', effort: 'high' }, [A, B]), B);
  assert.equal(memberOf({ agent: 'claude', model: 'opus', effort: '' }, [A, B]), null);
  assert.deepEqual(pickOfMember(B), { agent: 'claude', model: 'opus', effort: 'high', member: 'b' });
});

test('a member is told what was written for it, else ours for its role', () => {
  assert.equal(rulesOf(B, ROLES), 'Small commits');
  assert.equal(rulesOf(A, ROLES), 'Review well');
  assert.equal(rulesOf(C, ROLES), '');
  const plan = withRules({ member: 'b', crew: [{ member: 'a' }, { member: 'gone' }] }, [A, B], ROLES);
  assert.deepEqual(plan, { member: 'b', rules: 'Small commits', crew: [{ member: 'a', rules: 'Review well' }, { member: 'gone' }] });
});
