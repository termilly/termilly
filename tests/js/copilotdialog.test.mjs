// Tests for copilotdialog.js (src/Termilly.Desktop/wwwroot/js): a Copilot dialog too tall for its box, read page by page
// so the Chat's card says all of it. Run with: node --test tests/js/copilotdialog.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { pageOf, collect, paged, wholeDialog, MAX_PAGES } = await import('../../src/Termilly.Desktop/wwwroot/js/copilotdialog.js');

const CHOICES = [{ key: '1', label: 'Yes' }, { key: '2', label: 'No (Esc)' }];
const QUESTION = 'Do you want to allow this?';
const dialog = (body, unseen, title = 'Allow path access') => ({ title, context: [...body, ...(unseen ? [unseen] : []), QUESTION], choices: CHOICES });

const TOP = dialog(['Check worktree', 'git status', 'paths:', 'D:/a'], '↓ 3 more lines below · pgdn/space to view before approving');
const MIDDLE = dialog(['paths:', 'D:/a', 'D:/b', 'D:/c'], '↑ 2 above · ↓ 1 more line below · pgup/pgdn to scroll');
const END = dialog(['D:/a', 'D:/b', 'D:/c', 'D:/d'], '↑ 3 lines above · pgup to scroll up');

test('the line about what is out of sight splits a dialog into what scrolls and what stays', () => {
  assert.deepEqual(pageOf(TOP.context), { body: ['Check worktree', 'git status', 'paths:', 'D:/a'], tail: [QUESTION], above: false, below: true });
  assert.deepEqual([pageOf(MIDDLE.context)?.above, pageOf(MIDDLE.context)?.below], [true, true]);
  assert.deepEqual([pageOf(END.context)?.above, pageOf(END.context)?.below], [true, false]);
  assert.equal(pageOf(dialog(['all of it'], null).context), null, 'a dialog shown whole has none');
  assert.equal(pageOf(['3 more lines below the fold, he said']), null, 'words that only look like it');
});

test('a dialog shown whole is kept as it is, and nothing is paged', () => {
  const whole = dialog(['git status'], null);
  assert.equal(collect(null, whole), null);
  assert.equal(wholeDialog(null, whole), whole);
});

test('paged down to its end, the card says every row once, then the question', () => {
  let kept = collect(null, TOP);
  assert.equal(kept?.more, true, 'more below: page down');
  kept = collect(paged(kept), MIDDLE);
  assert.equal(kept?.more, true);
  kept = collect(paged(kept), END);
  assert.equal(kept?.more, false, 'its end was seen');
  assert.deepEqual(wholeDialog(kept, END).context, ['Check worktree', 'git status', 'paths:', 'D:/a', 'D:/b', 'D:/c', 'D:/d', QUESTION]);
});

test('a page that shares no row with the one before follows it whole', () => {
  const kept = collect(paged(collect(null, dialog(['a', 'b'], '↓ 2 more lines below · pgdn/space to scroll'))), dialog(['c', 'd'], '↑ 2 lines above · pgup to scroll up'));
  assert.deepEqual(kept?.body, ['a', 'b', 'c', 'd']);
});

test('the same page read again changes nothing', () => {
  const once = collect(null, TOP);
  assert.deepEqual(collect(once, TOP), once);
  const twice = collect(collect(paged(once), MIDDLE), MIDDLE);
  assert.deepEqual(twice?.body, ['Check worktree', 'git status', 'paths:', 'D:/a', 'D:/b', 'D:/c']);
});

test('once its end was seen, scrolling back up neither pages it down again nor loses rows', () => {
  let kept = collect(paged(collect(paged(collect(null, TOP)), MIDDLE)), END);
  kept = collect(kept, TOP);
  assert.equal(kept?.more, false);
  assert.equal(kept?.body.length, 7);
});

test('the next dialog starts over: another title, other choices, or the same ones at its top with other rows', () => {
  const kept = collect(paged(collect(null, TOP)), MIDDLE);
  const next = dialog(['Run tests', 'npm test', 'paths:', 'D:/x'], '↓ 1 more line below · pgdn/space to view before approving');
  assert.deepEqual(collect(kept, next)?.body, ['Run tests', 'npm test', 'paths:', 'D:/x']);
  assert.equal(collect(kept, next)?.pages, 0);
  assert.deepEqual(collect(kept, { ...TOP, title: 'Run command' })?.body, pageOf(TOP.context)?.body);
  assert.deepEqual(collect(kept, { ...MIDDLE, choices: [CHOICES[0]] })?.body, pageOf(MIDDLE.context)?.body);
});

test('a dialog that never reaches its end stops being paged', () => {
  let kept = collect(null, TOP);
  for (let i = 0; i < MAX_PAGES; i++) kept = collect(paged(kept), TOP);
  assert.equal(kept?.more, false);
});
