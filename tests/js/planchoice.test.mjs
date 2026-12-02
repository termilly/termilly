// Tests for planchoice.js: which Claude account a terminal runs on, and so which plan limits it shows, when one
// person uses several accounts (on this PC, servers and WSL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  accountKey, accountFromSession, keepLimits, moveAccount, claudeLimitsFor, subscribedFor, refreshedHere, isRemoteAgent, BILLING,
} from '../../src/Termilly.Desktop/wwwroot/js/planchoice.js';

/**
 * Plan limits with the 5-hour window used this much, come at this time.
 * @param {number} used
 * @param {number} [at]
 */
const limits = (used, at = 1) => ({ fiveHour: { used, resetsAt: null }, sevenDay: null, at });

/** This PC's account, signed in to organization A on Max. */
const pc = { org: 'A', billing: BILLING.plan, plan: 'max' };

/**
 * A terminal: on this PC, or with remote, a server's Claude that said its account (or not).
 * @param {string} id
 * @param {{ remote?: boolean, account?: any }} [o]
 */
const tab = (id, o = {}) => /** @type {any} */ ({ id, agent: { remote: !!o.remote }, account: o.account ?? null });

test('terminals on one account share its limits, wherever they run', () => {
  const accounts = new Map();
  const local = tab('1');
  const server = tab('2', { remote: true, account: { org: 'A', machine: 'me@box' } });
  keepLimits(accounts, accountKey(server, pc), limits(40, 5)); // the server's Claude replied
  assert.equal(claudeLimitsFor(local, accounts, pc)?.fiveHour?.used, 40);
  keepLimits(accounts, accountKey(null, pc), limits(42, 6)); // the refresh, for this PC's account
  assert.equal(claudeLimitsFor(server, accounts, pc)?.fiveHour?.used, 42);
  assert.ok(refreshedHere(server, pc), 'the refresh keeps a server on the same account fresh');
});

test('another account keeps its own limits, and the refresh doesn’t stand in for it', () => {
  const accounts = new Map();
  const other = tab('2', { remote: true, account: { org: 'B', machine: 'me@box' } });
  keepLimits(accounts, accountKey(null, pc), limits(10));
  assert.equal(claudeLimitsFor(other, accounts, pc), null);
  keepLimits(accounts, accountKey(other, pc), limits(90));
  assert.equal(claudeLimitsFor(other, accounts, pc)?.fiveHour?.used, 90);
  assert.equal(claudeLimitsFor(tab('1'), accounts, pc)?.fiveHour?.used, 10);
  assert.ok(!refreshedHere(other, pc));
});

test('when the account can’t be told, terminals on one machine share; one that said nothing keeps its own', () => {
  const a = tab('2', { remote: true, account: { machine: 'me@box' } });
  const b = tab('3', { remote: true, account: { machine: 'me@box' } });
  assert.equal(accountKey(a, pc), accountKey(b, pc));
  assert.notEqual(accountKey(a, pc), accountKey(tab('4', { remote: true, account: { machine: 'me@other' } }), pc));
  const silent = tab('5', { remote: true });
  assert.notEqual(accountKey(silent, pc), accountKey(null, pc), 'a server’s Claude may be another account than this PC’s');
  assert.notEqual(accountKey(silent, pc), accountKey(tab('6', { remote: true }), pc));
});

test('limits that came before this PC’s organization was known are its', () => {
  const accounts = new Map();
  keepLimits(accounts, accountKey(null, null), limits(30));
  moveAccount(accounts, accountKey(null, null), accountKey(null, pc));
  assert.equal(claudeLimitsFor(tab('1'), accounts, pc)?.fiveHour?.used, 30);
});

test('older limits never replace newer ones', () => {
  const accounts = new Map();
  keepLimits(accounts, 'org:A', limits(50, 10));
  keepLimits(accounts, 'org:A', limits(20, 5));
  assert.equal(accounts.get('org:A').limits.fiveHour.used, 50);
  keepLimits(accounts, 'tab:1', limits(5, 1));
  moveAccount(accounts, 'tab:1', 'org:A');
  assert.equal(accounts.get('org:A').limits.fiveHour.used, 50);
  assert.ok(!accounts.has('tab:1'));
});

test('costs are API value per account: a plan, unless it pays per prompt', () => {
  const accounts = new Map([
    ['org:A', { limits: null, plan: 'max', billing: BILLING.plan }],
    ['org:B', { limits: null, plan: null, billing: BILLING.api }],
    ['machine:me@box', { limits: limits(5), plan: null, billing: null }],
  ]);
  assert.equal(subscribedFor(tab('1'), accounts, pc), true);
  assert.equal(subscribedFor(tab('2', { remote: true, account: { org: 'B' } }), accounts, pc), false);
  assert.equal(subscribedFor(tab('3', { remote: true, account: { machine: 'me@box' } }), accounts, pc), true);
  assert.equal(subscribedFor(tab('4', { remote: true }), accounts, pc), false);
  assert.ok(isRemoteAgent(tab('4', { remote: true })));
});

test('a late account report from a session the terminal has left is ignored', () => {
  // The server's hook reads the account in the background: a new session may start before the old one's comes.
  const server = /** @type {any} */ ({ id: '2', agent: { remote: true, session: 's2' } });
  assert.equal(accountFromSession(server, 's1'), false, 'the old session\'s account replaced the new one\'s');
  assert.equal(accountFromSession(server, 's2'), true);
  // Before any session is known, or a report without one (an older server), it's taken as it is today.
  assert.equal(accountFromSession(/** @type {any} */ ({ id: '3', agent: { remote: true } }), 's1'), true);
  assert.equal(accountFromSession(server, null), true);
  // After the newer session ended (no agent now), the older one's report still doesn't replace the newer one's account.
  const ended = /** @type {any} */ ({ id: '4', agent: null, account: { org: 'B', session: 's2' } });
  assert.equal(accountFromSession(ended, 's1'), false, 'an ended session\'s account was replaced by an older one\'s');
  assert.equal(accountFromSession(/** @type {any} */ ({ id: '5', agent: null, account: null }), 's1'), true);
});
