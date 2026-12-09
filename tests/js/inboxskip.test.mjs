// Tests for when a terminal's news goes to the notification center (src/Termilly.Desktop/wwwroot/js/inboxskip.js).
// Run with: node --test tests/js/inboxskip.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { staysOut, focusSkips } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxskip.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');
const { SETTING_VALUES } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { centerWhen } = SETTING_VALUES;

const IN_TERMINAL = { terminal: true, workspace: true, app: true };
const IN_WORKSPACE = { terminal: false, workspace: true, app: true };
const IN_APP = { terminal: false, workspace: false, app: true };
const AWAY = { terminal: false, workspace: false, app: false };

test('each choice keeps news out only while what it names is in focus', () => {
  const out = when => [IN_TERMINAL, IN_WORKSPACE, IN_APP, AWAY].map(inFocus => staysOut(when, inFocus, false));
  assert.deepEqual(out(centerWhen.always), [false, false, false, false]);
  assert.deepEqual(out(centerWhen.terminal), [true, false, false, false]);
  assert.deepEqual(out(centerWhen.workspace), [true, true, false, false]);
  assert.deepEqual(out(centerWhen.app), [true, true, true, false]);
});

test('a terminal that always sends notifications is never kept out', () => {
  for (const when of centerWhen.all) assert.equal(staysOut(when, IN_TERMINAL, true), false);
});

test('a finish or an error kept out as it happened never comes in; the next news is decided afresh', () => {
  const skips = focusSkips();
  assert.equal(skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, out: true }), true);
  assert.equal(skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, out: false }), true);
  assert.equal(skips.skips({ tabId: 't1', key: 'error@2', status: STATUS.error, out: false }), false);
});

test('an unanswered request stays out only while the user is there', () => {
  const skips = focusSkips();
  assert.equal(skips.skips({ tabId: 't1', key: 'needs@1', status: STATUS.needs, out: true }), true);
  assert.equal(skips.skips({ tabId: 't1', key: 'needs@1', status: STATUS.needs, out: false }), false);
});

test('a closed terminal is forgotten', () => {
  const skips = focusSkips();
  skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, out: true });
  skips.forget('t1');
  assert.equal(skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, out: false }), false);
});
