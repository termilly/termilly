// Tests for HTML back to Markdown (src/Termilly.Desktop/wwwroot/js/htmlmarkdown.js, htmlinline.js), what the
// Notepad's Rich view writes a page with: every construct markdown.js draws comes back as the same Markdown, or as a
// normal form that draws the same and stays put; pasted HTML comes in as Markdown, its scripts and styles left out.
// Run with: node --test tests/js/htmlmarkdown.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml } from './minidom.mjs';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { markdownHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/markdown.js');
const { htmlMarkdown, htmlMarkdownPaste } = await import('../../src/Termilly.Desktop/wwwroot/js/htmlmarkdown.js');

/** Markdown drawn, then read back. @param {string} md */
const roundTrip = md => htmlMarkdown(parseHtml(markdownHtml(md)));
/** @param {string} html */
const fromHtml = html => htmlMarkdown(parseHtml(html));

/** Comes back exactly as written. @param {string} md */
function same(md) {
  assert.equal(roundTrip(md), md);
}

/** Comes back as `normal`, which draws the same and comes back as itself. @param {string} md @param {string} normal */
function normalises(md, normal) {
  assert.equal(roundTrip(md), normal);
  assert.equal(markdownHtml(normal), markdownHtml(md));
  assert.equal(roundTrip(normal), normal);
}

test('headings, paragraphs with their line breaks, rules', () => {
  same('# One\n\n## Two\n\n###### Six');
  same('A line\nand the next\n\nA paragraph');
  same('Above\n\n---\n\nBelow');
  same('Title\n===');
  normalises('## Closed ##', '## Closed');
  normalises('***', '---');
});

test('inline marks, code, links, images and bare addresses', () => {
  same('Some **bold**, *italic*, ~~gone~~ and `code` here');
  same('A [link](https://example.com/a) and https://example.com/b bare');
  same('Mail [me](mailto:a@b.c) and ![a cat](https://x.y/cat.png)');
  same('Code with a tick: ``a`b`` and more');
  same('@someone said so');
  normalises('__bold__ and _it_', '**bold** and *it*');
  normalises('<https://example.com>', 'https://example.com');
  normalises('[x](https://a.b "Title")', '[x](https://a.b)');
});

test('text that looks like Markdown is escaped, and reads back as the same text', () => {
  same('2 \\* 3 \\* 4 and a \\[bracket\\]');
  same('snake_case_name stays, \\_this\\_ does not');
  same('\\# not a heading\n\\> not a quote\n\\- not an item\n1\\. not a number');
  same('A back\\\\slash and a \\`tick');
  same('\\~\\~not struck\\~\\~ and ~/home');
});

test('lists: bullets, numbers from their start, nesting, tasks, more paragraphs', () => {
  same('- one\n- two\n  - two a\n  - two b\n- three');
  same('3. three\n4. four');
  same('- [ ] open\n- [x] done\n  - [ ] nested task');
  same('- first\n\n  more of first\n- second');
  same('1. one\n   - inside\n2. two');
  normalises('* star\n+ plus', '- star\n- plus');
  normalises('1. a\n1. b\n1. c', '1. a\n2. b\n3. c');
  normalises('- [X] upper', '- [x] upper');
});

test('quotes and code blocks keep what they hold', () => {
  same('> quoted\n> lines\n>\n> - with a list');
  same('> outer\n>\n> > inner');
  same('```js\nconst a = 1 < 2;\n  indented();\n```');
  same('```\nno language\n```');
  same('````\n```\nfence inside\n```\n````');
  normalises('~~~py\nx = 1\n~~~', '```py\nx = 1\n```');
  same('- item\n\n  ```sh\n  ls\n  ```');
});

test('tables keep their head, cells and alignment', () => {
  same('| a | b | c |\n| --- | :---: | ---: |\n| 1 | **2** | `3` |');
  same('| a \\| b | c |\n| --- | --- |\n| x | y |');
  normalises('a | b\n--|--\n1 | 2', '| a | b |\n| --- | --- |\n| 1 | 2 |');
});

test('a whole page comes back the same', () => {
  same('# Notes\n\nIntro with **bold** and a [link](https://a.b).\n\n- [ ] task\n- [x] done\n\n> quote\n\n```js\ncode();\n```\n\n| h | i |\n| --- | --- |\n| 1 | 2 |\n\n---\n\nEnd');
});

test('pasted HTML: word processor marks, nested blocks, no scripts or styles', () => {
  assert.equal(fromHtml('<b style="font-weight:normal"><p>Plain <span style="font-weight:700">bold</span> and <span style="font-style:italic">it</span></p></b>'),
    'Plain **bold** and *it*');
  assert.equal(fromHtml('<div><h2>Title</h2><div>line one<br>line two</div></div>'), '## Title\n\nline one\nline two');
  assert.equal(fromHtml('<p>a <script>alert(1)</script><style>p{}</style>b</p>'), 'a b');
  assert.equal(fromHtml('<p>x <a href="javascript:alert(1)">click</a> <img src="javascript:x" alt="pic"></p>'), 'x click pic');
  assert.equal(fromHtml('<p>\n  wrapped\n  source   text\n</p>'), 'wrapped source   text');
  assert.equal(fromHtml('<ul><li>a</li><ul><li>indented</li></ul><li>b</li></ul>'), '- a\n  - indented\n- b');
  assert.equal(fromHtml('<pre><code class="language-ts">let a: number;\n</code></pre>'), '```ts\nlet a: number;\n```');
  assert.equal(fromHtml('<p><b>bold <b>twice</b></b> <i> spaced </i></p>'), '**bold twice**  *spaced*');
  assert.equal(fromHtml('<table><tr><td>a</td><td align="right">b</td></tr><tr><td>1</td><td>2</td></tr></table>'),
    '| a | b |\n| --- | ---: |\n| 1 | 2 |');
});

test('what the Rich editor makes: no-break spaces, line breaks in code, a task box ticked', () => {
  assert.equal(fromHtml('<p>two&nbsp; spaces&nbsp;</p>'), 'two  spaces');
  assert.equal(fromHtml('<pre class="md-code" data-lang="js"><code>a();<br>b();</code></pre>'), '```js\na();\nb();\n```');
  assert.equal(fromHtml('<ul><li class="md-task"><input type="checkbox" checked> done</li><li class="md-task"><input type="checkbox"></li></ul>'),
    '- [x] done\n- [ ] ');
  assert.equal(fromHtml('<h1></h1><p></p><p>kept</p>'), 'kept');
});

test('a paste says whether it\'s blocks: a heading or list is, words in a paragraph aren\'t', () => {
  const paste = (/** @type {string} */ html) => htmlMarkdownPaste(parseHtml(html));
  assert.deepEqual(paste('<h2>Title</h2>'), { md: '## Title', blocks: true });
  assert.deepEqual(paste('<ul><li>a</li></ul>'), { md: '- a', blocks: true });
  assert.deepEqual(paste('<p>one</p><p>two</p>'), { md: 'one\n\ntwo', blocks: true });
  assert.deepEqual(paste('<b>bold</b> words'), { md: '**bold** words', blocks: false });
  assert.deepEqual(paste('<p>a <i>b</i></p>'), { md: 'a *b*', blocks: false });
});

test('a link or mark split in two keeps its spaces outside, so each half reads as a link or a mark', () => {
  assert.equal(fromHtml('<p><a href="https://a.b"> link</a> end</p>'), '[link](https://a.b) end');
  assert.equal(fromHtml('<p><strong> def</strong></p>'), '**def**');
  assert.equal(fromHtml('<p>x<a href="https://a.b"> </a>y</p>'), 'x y');
});
