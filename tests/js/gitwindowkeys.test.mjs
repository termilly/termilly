// @ts-check
// Tests for the keys that ring the Git window's row (js/gitwindowkeys.js).
// Run with: node --test tests/js/gitwindowkeys.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { goesAlong } = await import('../../src/Termilly.Desktop/wwwroot/js/gitwindowkeys.js');

test('only going along the list rings its row: not a screenshot\'s keys, nor typing', () => {
  for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) assert.equal(goesAlong(key), true, key);
  for (const key of ['Shift', 'Control', 'PrintScreen', 'Meta', 'a', 'F5']) assert.equal(goesAlong(key), false, key);
});
