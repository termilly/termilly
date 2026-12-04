// Tests for how the Settings page is laid out (js/settings/*.js): Terminal comes before Teams in the nav, the Terminal
// page's rows sit under named groups, and a row's description stays short enough to read at a glance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const settingsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/Termilly.Desktop/wwwroot/js/settings');
const source = (/** @type {string} */ file) => fs.readFileSync(path.join(settingsDir, file), 'utf8');

/** The longest a written-out description may be, in characters. */
const MAX_DESCRIPTION = 90;

/** The sections' names in the nav's order, as sections.js lists them. */
function navOrder() {
  const list = /\[(appearance,[^\]]+)\]\.map/.exec(source('sections.js'));
  assert.ok(list, 'the nav list in sections.js');
  return list[1].split(',').map(name => name.trim());
}

/**
 * Every row's description written out as plain text (one with ${...} in it is left out: its length depends on what
 * fills it), with its file and label; tags don't count.
 */
function descriptions() {
  /** A quoted string (' or `), its quote the n-th capture and its text the next. @param {number} n */
  const quoted = n => `(['\`])((?:\\\\.|(?!\\${n}).)*)\\${n}`;
  const rowCall = new RegExp(String.raw`row\(\s*${quoted(1)}\s*,\s*${quoted(3)}`, 'g');
  return fs.readdirSync(settingsDir).filter(f => f.endsWith('.js')).flatMap(file => [...source(file).matchAll(rowCall)]
    .map(m => ({ file, label: m[2], text: m[4].replace(/<[^>]*>/g, '') })))
    .filter(d => !d.text.includes('${'));
}

test('Terminal comes before Teams in the nav', () => {
  const order = navOrder();
  assert.ok(order.indexOf('terminal') >= 0 && order.indexOf('teams') >= 0);
  assert.ok(order.indexOf('terminal') < order.indexOf('teams'), order.join(', '));
});

test('every Terminal row is under a named group', () => {
  assert.doesNotMatch(source('terminal.js'), /group\(''/);
  for (const heading of ['Shell', 'Output', 'Mouse and clipboard', 'Clipboard history', 'Agents', 'Status bar']) {
    assert.match(source('terminal.js'), new RegExp(`group\\('${heading}'`), heading);
  }
});

test('descriptions are found to be checked', () => {
  assert.ok(descriptions().some(d => d.label === 'Default shell'));
});

test(`no description is longer than ${MAX_DESCRIPTION} characters`, () => {
  const long = descriptions().filter(d => d.text.length > MAX_DESCRIPTION).map(d => `${d.file} ${d.label}: ${d.text}`);
  assert.deepEqual(long, []);
});
