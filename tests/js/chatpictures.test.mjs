// Tests for the pictures under a sent prompt in the Chat view (js/compactlines.js, js/chatpictures.js, js/chatearlier.js).
// Run with: node --test tests/js/chatpictures.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

await import('./domstub.mjs');
const { linesHtml, linesParts } = await import('../../src/Termilly.Desktop/wwwroot/js/compactlines.js');
const { lineCache } = await import('../../src/Termilly.Desktop/wwwroot/js/linecache.js');
const { earlierSource } = await import('../../src/Termilly.Desktop/wwwroot/js/chatearlier.js');

const prompt = (text, pictures) => ({ key: 'u1', kind: 'prompt', text, done: true, failed: false, pictures });

test('a prompt shows a place for each picture sent with it, by the numbers its words use', () => {
  const html = linesHtml([prompt('[Image #4] like [Image #5]', 2)]);
  assert.equal(html.match(/cv-shot-waits/g).length, 2);
  assert.match(html, /data-line="u1" data-shot="0" title="Image #4"/);
  assert.match(html, /data-line="u1" data-shot="1" title="Image #5"/);
  assert.match(linesHtml([prompt('look', 1)]), /title="Image #1"/);
});

test('a prompt without pictures is drawn as before', () => {
  assert.doesNotMatch(linesHtml([prompt('look', null)]), /cv-shot/);
});

test('a picture that came is drawn though its line stayed the same; one that is gone is not asked for again', () => {
  const lines = [prompt('look', 2)];
  const cache = lineCache();
  const known = new Map();
  const how = { pictures: (key, i) => known.get(i) };
  linesParts(lines, undefined, how, cache);
  known.set(0, 'data:small').set(1, null);
  const [{ html }] = linesParts(lines, undefined, how, cache);
  assert.match(html, /<img src="data:small" alt="Image #1">/);
  assert.doesNotMatch(html, /cv-shot-waits/);
});

test('an earlier agent’s picture is asked for from its own session', () => {
  const tab = { handed: { talks: [{ agent: 'codex', session: 's1' }] } };
  assert.deepEqual(earlierSource(tab, 'earlier:s1:msg:1'), { agent: 'codex', session: 's1', key: 'msg:1' });
  assert.equal(earlierSource(tab, 'msg:1'), null);
  assert.equal(earlierSource({}, 'msg:1'), null);
});
