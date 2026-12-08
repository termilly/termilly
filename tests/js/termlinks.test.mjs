// Tests for joining a terminal's rows into the line a link is looked for in (src/Termilly.Desktop/wwwroot/js/termlinks.js).
// Run with: node --test tests/js/termlinks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = /** @type {any} */ ({ addEventListener() {} });
globalThis.document = /** @type {any} */ ({ addEventListener() {} });

const { logicalLine, registerLinks } = await import('../../src/Termilly.Desktop/wwwroot/js/termlinks.js');
const { findLinks } = await import('../../src/Termilly.Desktop/wwwroot/js/pathlinks.js');

/** A terminal `cols` wide showing these rows; a row given as { text, wrapped: true } is one the terminal wrapped onto. */
function term(cols, rows) {
  const lines = rows.map(r => (typeof r === 'string' ? { text: r, wrapped: false } : r));
  return {
    cols,
    buffer: { active: { length: lines.length, getLine: i => lines[i] && {
      isWrapped: lines[i].wrapped,
      translateToString: trim => (trim ? lines[i].text.trimEnd() : lines[i].text.padEnd(cols)),
    } } },
  };
}

/** Reads of a small screen's rows that only a loop without an end makes. */
const ENDLESS_READS = 10_000;

/** The same, its buffer full, as a full-screen program's always is: xterm then gives the first rows again past the last one. */
function fullTerm(cols, rows) {
  const t = term(cols, rows);
  const { length, getLine } = t.buffer.active;
  let reads = 0;
  t.buffer.active.getLine = i => {
    assert.ok(++reads < ENDLESS_READS, 'reads rows without end');
    return getLine(i % length);
  };
  return t;
}

const PATH = String.raw`D:\Development\termilly-site\research\mockups\icon-set\bare.html`;

test('a path a program moved whole to the next row joins at a space, even after a row that ends near the edge', () => {
  // Claude Code moved the path down because it didn't fit after "end of"; that row ends 2 columns from the edge.
  const first = '● I added a crisper version as option E, in the PowerShell 7 section at the end of';
  const t = term(first.length + 2, [first, `  ${PATH}.`]);
  assert.equal(logicalLine(t, 2).text, `${first} ${PATH}.`);
});

test('a path longer than a row, broken mid-word by a program, joins without a space', () => {
  const cols = 40;
  const long = String.raw`C:\Users\someone\a-very-long-folder-name\another-long-folder\file.txt`;
  const t = term(cols, [`  ${long.slice(0, cols - 2)}`, `  ${long.slice(cols - 2)}`]);
  assert.equal(logicalLine(t, 1).text, `  ${long}`);
});

test('a row filled to the last column was cut there: it joins without a space, even before a short rest', () => {
  const t = term(40, ['Documentation:  https://example.com/docs', '/setup']);
  assert.equal(logicalLine(t, 1).text, 'Documentation:  https://example.com/docs/setup');
});

test('an address moved whole after a long word joins at a space', () => {
  const first = 'Read the full installation documentation';
  const t = term(first.length + 2, [first, 'https://example.com/docs/setup/install']);
  assert.equal(logicalLine(t, 2).text, `${first} https://example.com/docs/setup/install`);
});

test('a row that ends well before the edge is a line of its own', () => {
  const t = term(80, ['Done.', '  next line']);
  assert.equal(logicalLine(t, 1).text, 'Done.');
});

test('a full screen whose every row is wrapped ends at its last row', () => {
  const rows = ['aaaa', 'bbbb', 'cccc'].map(text => ({ text, wrapped: true }));
  for (const y of [1, 2, 3]) assert.equal(logicalLine(fullTerm(4, rows), y).text, 'aaaabbbbcccc');
});

test("a full screen's last row doesn't go on in its first", () => {
  const t = fullTerm(20, ['/top', 'middle', 'https://example.com/']);
  assert.equal(logicalLine(t, 3).text, 'middle https://example.com/');
});

/**
 * The links a row gets where only these paths are real: each one's text, and where it starts and ends.
 * @param {number} cols @param {string[]} rows @param {number} y @param {string[]} real
 */
async function linksOn(cols, rows, y, real, onlyReal = true) {
  let provider;
  const t = { ...term(cols, rows), options: {}, registerLinkProvider: p => { provider = p; } };
  registerLinks(t, /** @type {any} */ ({}), { find: async text => findLinks(text).filter(l => real.includes(l.text)), onlyReal,
    active: () => true, title: () => '', open() {} });
  const links = await new Promise(done => { provider.provideLinks(y, done); });
  return (links ?? []).map(l => [l.text, l.range.start, l.range.end]);
}

const SITE = 'D:/Development/termilly-site/research/mockups/startup-logo/';
const CODEX = [
  '• Created six startup logo concepts and placed them alongside',
  '  the current Termilly mark in the startup logo mockups (/D:/',
  '  Development/termilly-site/research/mockups/startup-logo/',
  '  index.html).',
  '',
];

test('a path Codex broke after its slashes is one link, from each of its rows', async () => {
  for (const row of [2, 3, 4]) {
    assert.deepEqual(await linksOn(64, CODEX, row, [`${SITE}index.html`, SITE]), [[`${SITE}index.html`, { x: 59, y: 2 }, { x: 12, y: 4 }]]);
  }
});

test('a path Codex broke before a name with no extension, or after a hyphen, is one link too', async () => {
  const at = async (first, next, path) => (await linksOn(first.length + 2, [first, next], 2, [path])).map(l => l[0]);
  assert.deepEqual(await at('  The tool was built, and it is now in /D:/Development/project/bin/', '  executable', 'D:/Development/project/bin/executable'), ['D:/Development/project/bin/executable']);
  assert.deepEqual(await at('  The mockups are done and saved in the folder /D:/Development/startup-', '  logo/index.html', 'D:/Development/startup-logo/index.html'), ['D:/Development/startup-logo/index.html']);
  assert.deepEqual(await at('  The mockups are done and saved in the folder for them, startup-', '  logo/index.html', 'startup-logo/index.html'), ['startup-logo/index.html']);
});

test('a folder that ends a row stays a link of its own when the next row is something else', async () => {
  const first = 'The mockups are in D:/Development/site/';
  const on = async (next, y, real) => (await linksOn(first.length + 2, [first, next], y, real)).map(l => l[0]);
  const real = ['D:/Development/site/', 'docs/setup.md'];
  assert.deepEqual(await on('docs/setup.md', 1, real), ['D:/Development/site/']);
  assert.deepEqual(await on('docs/setup.md', 2, real), ['docs/setup.md']);
  assert.deepEqual(await on('together with the notes', 1, real), ['D:/Development/site/']);
});

test('links that aren\'t checked on disk (web addresses) never join a row after a slash', async () => {
  assert.deepEqual(await linksOn(64, CODEX, 4, [`${SITE}index.html`], false), []);
});
