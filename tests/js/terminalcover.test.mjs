// Tests for the terminals wholly covered by their agent's view (src/Termilly.Desktop/wwwroot/js/terminalcover.js).
// Run with: node --test tests/js/terminalcover.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { setCovered, isCovered } = await import('../../src/Termilly.Desktop/wwwroot/js/terminalcover.js');

test('a terminal is covered only while its view says so', () => {
  const tab = {}, other = {};
  assert.equal(isCovered(tab), false);
  setCovered(tab, true);
  assert.equal(isCovered(tab), true);
  assert.equal(isCovered(other), false);
  setCovered(tab, false);
  assert.equal(isCovered(tab), false);
});
