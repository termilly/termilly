// @ts-check
// Tests of the links in the Chat's words (js/chatlinktext.js): short names, named links, and where text stays whole.
// Run with: node --test tests/js/chatlinktext.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { wordsHtml, linkedHtml, namedPaths } = await import('../../src/Termilly.Desktop/wwwroot/js/chatlinktext.js');

/** The paths of a text, found where they stand. @param {string} text @param {...string} paths */
const at = (text, ...paths) => paths.map(p => ({ start: text.indexOf(p), end: text.indexOf(p) + p.length, text: p }));
/** @param {string} html */
const words = html => html.replace(/<[^>]*>/g, '');
/** @param {string} text @param {...string} paths */
const drawn = (text, ...paths) => wordsHtml(text, at(text, ...paths));

test('a file shows by its name and line, with its kind’s icon; a folder as written', () => {
  const html = drawn('In src/js/a.js:118 and D:\\x\\b.md', 'src/js/a.js:118', 'D:\\x\\b.md');
  assert.equal(words(html), 'In a.js:118 and b.md');
  assert.match(html, /data-link="src\/js\/a\.js:118".*data-kind="code".*data-kind="markdown"/);
  const folder = wordsHtml('research/mockups', [{ start: 0, end: 16, text: 'research/mockups', folder: true }]);
  assert.equal(words(folder), 'research/mockups');
  assert.match(folder, /data-kind="folder"/);
});

test('a web address shows its site and last part', () => {
  for (const [address, shown] of [['http://h:8790/mockups/chat/', 'h:8790 / chat'], ['https://a.b/', 'a.b'], ['https://a.b?x=1', 'a.b'], ['https://a.b/x%20y', 'a.b / x y'], ['https://a.b/100%', 'a.b / 100%']]) {
    assert.equal(words(wordsHtml(address)), shown);
  }
});

test('a named link shows its name, without Markdown’s marks', () => {
  assert.equal(words(drawn('See [`the` **plan**](docs/a.md), ok', 'docs/a.md')), 'See the plan, ok');
  assert.equal(words(wordsHtml('It is [here](https://a.b/w_(x)). And ![shot](https://a.b/s.png "A")')), 'It is here. And shot');
  assert.equal(words(wordsHtml('[a [b] c](https://a.b)')), 'a [b] c');
});

test('a name that only says the address again is short too', () => {
  assert.equal(words(wordsHtml('[https://a.b/c/d](https://a.b/c/d)')), 'a.b / d');
  const text = '[src/a.js](src/a.js:12)';
  assert.equal(words(wordsHtml(text, [{ start: 1, end: 9, text: 'src/a.js' }, { start: 11, end: 22, text: 'src/a.js:12' }])), 'a.js:12');
});

test('code that is only a path loses its box; a path in a command stays whole in it', () => {
  assert.doesNotMatch(drawn('In `src/a.js`.', 'src/a.js'), /<code>/);
  const html = drawn('Run `node --test tests/a.mjs`', 'tests/a.mjs');
  assert.match(html, /^Run <code>node --test <span class="cv-link"[^>]* data-quiet>tests\/a\.mjs<\/span><\/code>$/);
});

test('a code block and a named link written as code stay as written', () => {
  const block = 'So:\n```sh\ncp src/a.js [x](https://a.b/c)\n```\nthen lib/b.js';
  assert.equal(words(drawn(block, 'src/a.js', 'lib/b.js')), block.replace('lib/', ''));
  assert.equal(words(wordsHtml('Write `[x](https://a.b/c)` so')), 'Write [x](https://a.b/c) so');
});

test('a step’s links stay as written, a prompt’s Markdown too', () => {
  const quiet = linkedHtml('src/a.js', at('src/a.js', 'src/a.js'), { quiet: true });
  assert.match(quiet, / data-quiet>src\/a\.js<\/span>$/);
  assert.equal(words(linkedHtml('see [x](https://a.b/c)', [])), 'see [x](a.b / c)');
});

test('names are escaped, and an icon never cuts a letter in two', () => {
  assert.match(wordsHtml('[ab😀<i>](https://a.b)'), /ab😀<\/span>&lt;i&gt;<\/span>$/);
});

test('only local addresses are looked for', () => {
  const line = '[a](https://x.y) [b](#top) [c](mailto:q@x.y) [d](file:///D:/x/a%20b.md) [e](D:\\p (x86)\\e.cs#L4-L9)';
  assert.deepEqual(namedPaths(line).map(p => p.text), ['D:/x/a b.md', 'D:\\p (x86)\\e.cs:4']);
});

test('two links in a row are two, and a bare file name with its line is looked for', () => {
  const html = wordsHtml('[a](https://a.test/x)[b](https://b.test/y)');
  assert.equal(words(html), 'ab');
  assert.match(html, /data-link="https:\/\/a\.test\/x".*data-link="https:\/\/b\.test\/y"/s);
  assert.deepEqual(namedPaths('[entry](Program.cs:42)').map(p => p.text), ['Program.cs:42']);
});

test('a name that is only the start of its path stays', () => {
  assert.equal(words(drawn('[src/api](src/api/client.js)', 'src/api/client.js')), 'src/api');
});

test('the words written are kept beside the short ones, for a jump to them', () => {
  assert.match(wordsHtml('https://a.b/x**y'), /data-written="https:\/\/a\.b\/x\*\*y"/);
  assert.match(drawn('[`a`](docs/a.md)', 'docs/a.md'), /data-written="\[a\]\(docs\/a\.md\)"/);
});

test('a text with the character that stands for a link, or a very long address, is drawn all the same', () => {
  const html = wordsHtml('`curl https://a.b/\uE0000\uE000`');
  assert.equal((html.match(/<span/g) ?? []).length, 1);
  const started = Date.now();
  namedPaths(`[x](a.${'a'.repeat(100_000)})`);
  namedPaths(`[x](a.b${' '.repeat(100_000)}`);
  assert.ok(Date.now() - started < 1000);
});
