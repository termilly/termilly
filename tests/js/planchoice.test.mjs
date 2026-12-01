// Tests for planchoice.js: which Claude plan limits a terminal shows when one person uses several accounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claudeLimitsFor, subscribedFor, isRemoteAgent } from '../../src/Termilly.Desktop/wwwroot/js/planchoice.js';

/**
 * Plan limits with the 5-hour window used this much.
 * @param {number} used
 */
const limits = used => ({ fiveHour: { used, resetsAt: null }, sevenDay: null, at: 1 });

/** What the refresh read for the account signed in on this PC. */
const local = limits(10);

test('a terminal shows its own Claude’s limits, never another account’s', () => {
  const own = limits(80);
  assert.equal(claudeLimitsFor(/** @type {any} */ ({ planLimits: own }), local), own);
  assert.equal(claudeLimitsFor(/** @type {any} */ ({ planLimits: own, agent: { remote: true } }), local), own);
});

test('until its Claude reports, a terminal on this PC shows this PC’s account', () => {
  assert.equal(claudeLimitsFor(/** @type {any} */ ({ agent: { state: 'idle' } }), local), local);
  assert.equal(claudeLimitsFor(null, local), local);
});

test('a server’s or WSL’s Claude may be another account: no stand-in from this PC', () => {
  const remote = /** @type {any} */ ({ agent: { state: 'working', remote: true } });
  assert.ok(isRemoteAgent(remote));
  assert.equal(claudeLimitsFor(remote, local), null);
});

test('costs are API value only where that terminal’s account is on a plan', () => {
  const remote = /** @type {any} */ ({ agent: { remote: true } });
  assert.equal(subscribedFor(remote, 'max', local), false); // this PC's plan says nothing about the server's account
  assert.equal(subscribedFor(/** @type {any} */ ({ agent: { remote: true }, planLimits: limits(5) }), null, null), true);
  assert.equal(subscribedFor(/** @type {any} */ ({ agent: {} }), 'max', null), true);
  assert.equal(subscribedFor(/** @type {any} */ ({ agent: {} }), null, null), false);
});

test('a new session in the same terminal may be another account: the last one’s limits stop counting', () => {
  const own = { ...limits(90), session: 'old' };
  const tab = /** @type {any} */ ({ planLimits: own, agent: { session: 'new', remote: true } });
  assert.equal(claudeLimitsFor(tab, local), null);
  tab.agent.session = 'old';
  assert.equal(claudeLimitsFor(tab, local), own);
});
