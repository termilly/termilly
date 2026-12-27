// @ts-check
// Tests for the parts of an answer in the contents beside a chat in Focus (src/Termilly.Desktop/wwwroot/js/chatparts.js).
// Run with: node --test tests/js/chatparts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { partsOf, headingsIn, headingAt } = await import('../../src/Termilly.Desktop/wwwroot/js/chatparts.js');
const { COMPACT_KIND } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
/** @param {string[]} texts */
const answer = (...texts) => partsOf(texts.map((text, i) => ({ key: String(i), kind: COMPACT_KIND.reply, text })));
/** @param {string[]} texts */
const parts = (...texts) => answer(...texts).map((/** @type {any} */ part) => part.name);

test('an answer\'s parts are its headings and its lines all in bold, over all its replies', () => {
  assert.deepEqual(parts('## What was wrong\nThe **menu** was drawn twice.\n**The fix**\nOne check.', '### Tests ##\n## What was wrong'), ['What was wrong', 'The fix', 'Tests', 'What was wrong']);
});

test('a # in code is no heading, nor is a # without a space', () => {
  assert.deepEqual(parts('# One\n```sh\n# install\n```\n#12 is fixed\n# Two'), ['One', 'Two']);
});

test('one heading alone, or none, makes no parts', () => {
  assert.deepEqual([parts('# Done\nAll of it.'), parts('Done.'), parts()], [[], [], []]);
});

test('a long answer lists its first parts', () => {
  assert.equal(parts(Array.from({ length: 30 }, (_, i) => `# Part ${i}`).join('\n')).length, 12);
});

test('a part\'s name has no marks', () => assert.deepEqual(parts('# The `menu` is **fixed**\n# Two'), ['The menu is fixed', 'Two']));

test('a heading with no name is none', () => {
  assert.deepEqual(parts('**Intro**\n** **\n#  #\n## Summary'), ['Intro', 'Summary']);
  assert.equal(headingAt('a\nb', { name: '', line: '', before: 0 }), -1);
});

test('each heading is found where it is: alike ones, ones that start with code, and past the same words in the text', () => {
  const reply = '## Fix `a.js`\nThe fix.\n## Fix `b.js`\n```\n# Tests\n```\nTests\n## `npm` runs\n# Tests\n**Tests**\n## Fix `a.js`';
  const drawn = '## Fix a.js\nThe fix.\n## Fix b.js\n```\n# Tests\n```\nTests\n## npm runs\n# Tests\nTests\n## Fix a.js';
  const lines = headingsIn(reply).map((/** @type {any} */ heading) => drawn.slice(0, headingAt(drawn, heading)).split('\n').length);
  assert.deepEqual(lines, [1, 3, 8, 9, 10, 11]);
});

test('a part knows its reply', () => assert.deepEqual(answer('Looking.', '# One', '# One').map((/** @type {any} */ part) => part.reply), [1, 2]));
