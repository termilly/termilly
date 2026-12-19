// What a check for an update the user asked for says once it's done (js/updaterules.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, UP_TO_DATE } from '../../src/Termilly.Desktop/wwwroot/js/updaterules.js';

test('nothing newer: the user is told they are up to date, in the words they gave', () => {
  assert.equal(UP_TO_DATE, 'You are up to date!');
  assert.equal(checkAnswer({ available: null }), UP_TO_DATE);
});

test('a newer version is named, and a check that failed says so', () => {
  assert.equal(checkAnswer({ available: { version: '1.11.0' } }), 'Termilly 1.11.0 is available.');
  assert.equal(checkAnswer({ available: null, failed: true }), 'Couldn’t reach the update server; it tries again later.');
});
