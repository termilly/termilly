// Tests for file paths found in a terminal's output (src/Termilly.Desktop/wwwroot/js/pathlinks.js).
// Run with: node --test tests/js/pathlinks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLinks } from '../../src/Termilly.Desktop/wwwroot/js/pathlinks.js';

const texts = line => findLinks(line).map(p => p.text);

test('a Windows path with a short (8.3) folder name is found whole', () => {
  const path = String.raw`C:\Users\ALEKSA~1.MIL\AppData\Local\Temp\netmon.csv`;
  assert.deepEqual(texts(path), [path]);
  assert.deepEqual(texts(`Saved to ${path}.`), [path]);
});

test('a short name with punctuation before its "~" is found whole too', () => {
  for (const path of [String.raw`C:\Users\ABC-~1.MIL\AppData\Local\Temp\netmon.csv`, String.raw`C:\$WIN_~1\logs\setup.log`]) {
    assert.deepEqual(texts(path), [path]);
  }
});

test('a relative path in Markdown strikethrough is still found', () => {
  assert.deepEqual(texts('~~src/app.ts~~'), ['src/app.ts']);
});

test('Claude\'s tool lines link only their path', () => {
  assert.deepEqual(texts('● Update(src/app.ts)'), ['src/app.ts']);
  assert.deepEqual(texts('Wrote 12 lines to docs/plan.md'), ['docs/plan.md']);
});

test('a relative path keeps its line and column', () => {
  assert.deepEqual(texts(String.raw`error at ..\b\c.cs:12:5`), [String.raw`..\b\c.cs:12:5`]);
  assert.deepEqual(texts('see src/a.ts:40.'), ['src/a.ts:40']);
});

test('a compiler\'s (line,column) ending stays on the path', () => {
  assert.deepEqual(texts(String.raw`at D:\dev\a.cs(12,5)`), [String.raw`D:\dev\a.cs(12,5)`]);
});

test('absolute Windows, share and Unix paths are found', () => {
  assert.deepEqual(texts(String.raw`D:\Development\termilly\README.md`), [String.raw`D:\Development\termilly\README.md`]);
  assert.deepEqual(texts(String.raw`\\server\share\a.txt`), [String.raw`\\server\share\a.txt`]);
  assert.deepEqual(texts('in ~/src/notes and /usr/bin/env'), ['~/src/notes', '/usr/bin/env']);
});

test('a path inside a web address is left to the address', () => {
  assert.deepEqual(texts('https://example.com/docs/a.html'), []);
});
