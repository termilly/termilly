// Tests for a To do task as a team run's goal (src/Termilly.Desktop/wwwroot/js/teamstate.js): its title, a colon,
// then its description, so the two don't run together where the goal shows on one line.
// Run with: node --test tests/js/teamgoal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { goalOfTask } = await import('../../src/Termilly.Desktop/wwwroot/js/teamstate.js');

// The title keeps its own first line: the host names the run (and its branch) from it.
test('a task with a description: title and a colon, then the description on the next line', () => {
  assert.equal(goalOfTask({ text: 'Notepad export', details: ' Pages save as Markdown.\n' }), 'Notepad export:\nPages save as Markdown.');
});

test('a task without one is just its title', () => {
  assert.equal(goalOfTask({ text: 'Notepad export', details: '  ' }), 'Notepad export');
  assert.equal(goalOfTask({ text: 'Notepad export' }), 'Notepad export');
});

test('a title that ends in its own colon or full stop gets no second one', () => {
  assert.equal(goalOfTask({ text: 'Notepad export:', details: 'Pages' }), 'Notepad export:\nPages');
  assert.equal(goalOfTask({ text: 'Fix the dot.', details: 'Only on new output' }), 'Fix the dot.\nOnly on new output');
});
