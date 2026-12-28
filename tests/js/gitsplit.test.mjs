// @ts-check
// Tests for the Git window's split between a commit's files and the diff under them (js/gitsplit.js), and the keys that
// ring the list's row (js/gitwindowkeys.js). Run with: node --test tests/js/gitsplit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { filesHeight } = await import(`${js}gitsplit.js`);
const { goesAlong } = await import(`${js}gitwindowkeys.js`);

test('the files are as tall as dragged, with room left for a few of them and for the diff', () => {
  assert.equal(filesHeight(200, 800), 200);
  assert.equal(filesHeight(-40, 800), 60, 'two files at least');
  assert.equal(filesHeight(790, 800), 680, 'and some of the diff');
  assert.equal(filesHeight(100, 90), 60, 'a low window keeps the files');
});

test('only going along the list rings its row: not a screenshot\'s keys, nor typing', () => {
  for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) assert.equal(goesAlong(key), true, key);
  for (const key of ['Shift', 'Control', 'PrintScreen', 'Meta', 'a', 'F5']) assert.equal(goesAlong(key), false, key);
});
