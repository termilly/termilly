// Tests for the Chat view's saved prompts menu (js/compacttools.js): the prompts, then Manage snippets under a line.
// Run with: node --test tests/js/compacttools.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { promptRows } = await import(`${js}/compacttools.js`);
const { SEPARATOR } = await import(`${js}/popups.js`);
const { MANAGE_SNIPPETS } = await import(`${js}/snippetswindow.js`);
const { ICONS } = await import(`${js}/ui.js`);

const noop = () => {};

test('saved prompts have no icon; Manage snippets keeps its own under a line', () => {
  const rows = promptRows([{ value: 'a', label: 'Review', detail: 'Look over it' }], noop, noop);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].label, 'Review');
  assert.equal(rows[0].icon, undefined);
  assert.equal(rows[1], SEPARATOR);
  assert.equal(rows[2].label, MANAGE_SNIPPETS);
  assert.equal(rows[2].icon, ICONS.settings);
});

test('with no saved prompts the menu says so and still ends with Manage snippets', () => {
  const rows = promptRows([], noop, noop);
  assert.ok(rows[0].disabled);
  assert.equal(rows.at(-1).label, MANAGE_SNIPPETS);
});
