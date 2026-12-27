// @ts-check
// Tests for the parts of an answer in the contents beside a chat in Focus (src/Termilly.Desktop/wwwroot/js/chatparts.js).
// Run with: node --test tests/js/chatparts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { partsOf, partName } = await import('../../src/Termilly.Desktop/wwwroot/js/chatparts.js');
const { COMPACT_KIND } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
/** @param {string[]} texts */
const parts = (...texts) => partsOf(texts.map((text, i) => ({ key: String(i), kind: COMPACT_KIND.reply, text })));

test('an answer\'s parts are its headings and its lines all in bold, over all its replies, each once', () => {
  assert.deepEqual(parts('## What was wrong\nThe **menu** was drawn twice.\n**The fix**\nOne check.', '### Tests ##\n## What was wrong'), ['What was wrong', 'The fix', 'Tests']);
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

test('a part\'s name has no marks', () => assert.equal(partName('The `menu` is **fixed**'), 'The menu is fixed'));
