// Tests for the Notepad's Rich view as pure steps (src/Termilly.Desktop/wwwroot/js/richtext.js, markdown.js's
// blocks, edithistory.js): a page split into its blocks and put back together is the same text; an edited block comes
// back in its normal form and the rest stays as written; a place maps between the Markdown and the text shown; blocks
// the view can't write back are kept out of its reach; links go on and off; Undo steps.
// Run with: node --test tests/js/richtext.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml, textOfHtml } from './minidom.mjs';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { markdownChunks, markdownHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/markdown.js');
const { htmlMarkdown } = await import('../../src/Termilly.Desktop/wwwroot/js/htmlmarkdown.js');
const { joinPieces, shownAt, sourceAt, writesBack, linkAround, unlink, addLink, insertMarkdown, keepsKept, wordsOnLines, othersUnchanged, editKeepsBlocks } =
  await import('../../src/Termilly.Desktop/wwwroot/js/richtext.js');
const { editHistory, JOIN_TYPING_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/edithistory.js');

const PAGE = '\n# Title\nIntro *line*\n\n\n- a\n- b\n\n```js\nx();\n\n```\n<!-- note -->\nTail para\n';

/** The page's pieces as the view has them before any edit. @param {string} text */
function keptPieces(text) {
  const { chunks, tail } = markdownChunks(text);
  return { chunks, tail, pieces: chunks.map((c, index) => ({ source: c.source, kept: true, index, before: c.before })) };
}

test('a page split into its blocks: each block drawn as the whole page draws it, the text between kept', () => {
  const { chunks, tail } = markdownChunks(PAGE);
  assert.deepEqual(chunks.map(c => c.source), ['# Title', 'Intro *line*', '- a\n- b', '```js\nx();\n\n```', '<!-- note -->\nTail para']);
  assert.equal(chunks.map(c => c.html).join(''), markdownHtml(PAGE));
  assert.equal(chunks.map(c => c.before + c.source).join('') + tail, PAGE);
  for (const c of chunks) assert.equal(PAGE.slice(c.from, c.to), c.source);
  assert.deepEqual(markdownChunks(''), { chunks: [], tail: '' });
});

test('nothing edited: the page comes back exactly, its first and last blank lines too', () => {
  const { pieces, chunks, tail } = keptPieces(PAGE);
  const joined = joinPieces(pieces, { count: chunks.length, tail });
  assert.equal(joined.text, PAGE);
  assert.deepEqual(joined.spans, chunks.map(c => ({ from: c.from, to: c.to })));
});

test('one block edited: it gets blank lines round it, the others keep what was between them', () => {
  const { pieces, chunks, tail } = keptPieces(PAGE);
  pieces[1] = { source: 'Intro *line* changed', kept: false };
  assert.equal(joinPieces(pieces, { count: chunks.length, tail }).text,
    '\n# Title\n\nIntro *line* changed\n\n- a\n- b\n\n```js\nx();\n\n```\n<!-- note -->\nTail para\n');
  // The last block edited: the page still ends on a line end.
  pieces[4] = { source: 'New end', kept: false };
  assert.ok(joinPieces(pieces, { count: chunks.length, tail }).text.endsWith('```\n\nNew end\n'));
});

test('blocks taken out or emptied leave no gap; a block typed new goes in between', () => {
  const { pieces, chunks, tail } = keptPieces('one\n\ntwo\n\nthree');
  const joined = joinPieces([pieces[0], { source: '  ', kept: false }, { source: 'new', kept: false }, pieces[2]], { count: chunks.length, tail });
  assert.equal(joined.text, 'one\n\nnew\n\nthree');
  assert.equal(joined.spans[1], null);
  assert.deepEqual(joined.spans[2], { from: 5, to: 8 });
});

test('a place in the Markdown is found in the text shown, and back', () => {
  const md = 'Hello **world** and [a link](https://x.y) end';
  assert.equal(shownAt(md, 0, textOfHtml), 0);
  assert.equal(shownAt(md, md.indexOf('world'), textOfHtml), 6);
  assert.equal(shownAt(md, md.indexOf(' and'), textOfHtml), 11);
  assert.equal(shownAt(md, md.indexOf('link'), textOfHtml), 18);
  // A start goes inside the marks, an end stays inside them too.
  assert.equal(sourceAt(md, 6, textOfHtml, false), md.indexOf('world'));
  assert.equal(sourceAt(md, 11, textOfHtml, true), md.indexOf('**', 9));
  assert.equal(sourceAt(md, 18, textOfHtml, false), md.indexOf('link'));
  const heading = '## Heading';
  assert.equal(sourceAt(heading, 3, textOfHtml, false), 6);
  assert.equal(shownAt(heading, 6, textOfHtml), 3);
});

test('a place in a list item, a task and a code block maps through their markers', () => {
  const list = '- one\n- [x] two\n  - three';
  assert.equal(sourceAt(list, 3, textOfHtml, false), list.indexOf('one') + 3);
  // A task's box is followed by a space in the text shown.
  assert.equal(sourceAt(list, 'one t'.length, textOfHtml, false), list.indexOf('two') + 1);
  assert.equal(sourceAt(list, 'one twothr'.length, textOfHtml, false), list.indexOf('three') + 3);
  assert.equal(shownAt(list, list.indexOf('[x]') + 1, textOfHtml), 'one'.length);
  const code = '```js\nlet a;\nlet b;\n```';
  assert.equal(sourceAt(code, 'let a;\nl'.length, textOfHtml, false), code.indexOf('let b') + 1);
});

test('blocks the view can write back, and those it keeps as written', () => {
  const parse = parseHtml;
  const chunk = (/** @type {string} */ source) => markdownChunks(source).chunks[0];
  for (const md of ['# Title', 'Some **bold** and `code`', '- [ ] a\n- [x] b', '> quote', '```js\nx\n```',
    '| a | b |\n| --- | :---: |\n| 1 | 2 |', '---', 'A https://bare.link here', '<https://angle.link>']) {
    assert.equal(writesBack(chunk(md), parse), true, md);
  }
  for (const md of ['Text <!-- hidden --> here', 'A [relative](./docs/a.md) link', 'Raw <b>html</b>', '![img](local.png)']) {
    assert.equal(writesBack(chunk(md), parse), false, md);
  }
});

test('an edited block written back draws as the HTML it was edited into', () => {
  const html = '<h2>Edited <strong>title</strong></h2><p>with <em>more</em><br>lines</p>';
  assert.equal(markdownHtml(htmlMarkdown(parseHtml(html))), html);
});

test('links: the one around the selection is found and taken off, a new one goes round the words', () => {
  const text = 'See [the docs](https://a.b/c) and [more](https://d.e).';
  const words = text.indexOf('docs');
  const link = linkAround(text, words, words + 2);
  assert.deepEqual(link, { from: 4, to: 29, words: 'the docs' });
  assert.equal(linkAround(text, 0, 3), null);
  assert.equal(linkAround(text, words, text.indexOf('more')), null);
  assert.deepEqual(unlink(text, /** @type {any} */ (link)), { text: 'See the docs and [more](https://d.e).', selectionStart: 4, selectionEnd: 12 });
  const added = addLink('go here now', 3, 7, ' https://x.y/a b ');
  assert.equal(added.text, 'go [here](https://x.y/a%20b) now');
  assert.equal(added.selectionStart, 'go [here](https://x.y/a%20b)'.length);
  assert.equal(addLink('a  b', 2, 2, 'https://x.y').text, 'a [https://x.y](https://x.y) b');
});

test('pasted Markdown: words go in the line, blocks on lines of their own', () => {
  assert.equal(insertMarkdown('ab cd', 2, 2, '**x**').text, 'ab**x** cd');
  const blocks = insertMarkdown('ab cd', 2, 3, '# T\n\npara');
  assert.equal(blocks.text, 'ab\n\n# T\n\npara\n\ncd');
  assert.equal(blocks.selectionStart, 'ab\n\n# T\n\npara'.length);
  assert.equal(insertMarkdown('', 0, 0, '# T\n\npara').text, '# T\n\npara');
});

test('Undo: typing close together is one step, a command its own; Redo goes forward until a new change', () => {
  let time = 0;
  const history = editHistory(() => time);
  history.reset('a');
  history.record('ab', true);
  time += JOIN_TYPING_MS / 2;
  history.record('abc', true);
  history.record('**abc**', false);
  time += JOIN_TYPING_MS / 2;
  history.record('**abc**d', true);
  time += JOIN_TYPING_MS * 2;
  history.record('**abc**de', true);
  assert.equal(history.undo(), '**abc**d');
  assert.equal(history.undo(), '**abc**');
  assert.equal(history.undo(), 'abc');
  assert.equal(history.undo(), 'a');
  assert.equal(history.undo(), null);
  assert.equal(history.redo(), 'abc');
  history.record('abcX', true);
  assert.equal(history.redo(), null);
  assert.equal(history.undo(), 'abc');
});

test('a comment that runs over several blocks stays in one, kept as written, and none of it shows', () => {
  const { chunks } = markdownChunks('<!--\n# secret\n\n- hidden\n-->\nAfter\n\n# Shown');
  assert.deepEqual(chunks.map(c => c.source), ['<!--\n# secret\n\n- hidden\n-->', 'After', '# Shown']);
  assert.equal(chunks[0].html, '');
  assert.equal(writesBack(chunks[0], parseHtml), false);
  // Never closed: it runs to the page's end, as the whole page reads it.
  assert.deepEqual(markdownChunks('Before\n\n<!-- open\n\n# not shown').chunks.map(c => c.source), ['Before', '<!-- open\n\n# not shown']);
});

test('what a block\'s HTML doesn\'t show keeps it out of reach: a link\'s title, a fence\'s words after its language', () => {
  const chunk = (/** @type {string} */ source) => markdownChunks(source).chunks[0];
  assert.equal(writesBack(chunk('[hello](https://example.com "title") more'), parseHtml), false);
  assert.equal(writesBack(chunk('```js extra-info\nx\n```'), parseHtml), false);
  assert.equal(writesBack(chunk('```js\nx\n```'), parseHtml), true);
});

test('a change keeps the blocks kept as written only if each stays whole and a block of its own', () => {
  const text = 'before\n\nA [relative](./a.md) link\n\nafter';
  const from = text.indexOf('A [');
  const kept = [{ from, to: from + 'A [relative](./a.md) link'.length }];
  const keeps = (/** @type {string} */ after, /** @type {{ start: number, end: number } | null} */ sel = null) => keepsKept(kept, text, after, sel);
  // Beside it, a blank line away: fine.
  assert.equal(keeps(text.replace('before', 'before!')), true);
  assert.equal(keeps(text.replace('after', '## after')), true);
  assert.equal(keeps(text.replace('before\n\n', '')), true);
  assert.equal(keeps(text.replace('\n\nafter', '\n\nnew\n\nafter')), true);
  // A heading's marks put right at its start, words added at its end, a change inside it: refused.
  assert.equal(keeps(text.replace('A [', '## A [')), false);
  assert.equal(keeps(text.replace('link\n', 'linkX\n')), false);
  assert.equal(keeps(text.replace('relative', 'other')), false);
  assert.equal(keeps('replacement'), false);
  // Joined to the text before or after it: it would read as part of that block.
  assert.equal(keeps(text.replace('before\n\n', 'before\n')), false);
  assert.equal(keeps(text.replace('link\n\nafter', 'link\nafter')), false);
  // A selection taking it in, even when the change itself leaves it be.
  assert.equal(keeps(text, { start: 0, end: text.length }), false);
  assert.equal(keeps(text.replace('before', 'b'), { start: 0, end: from + 1 }), false);
  assert.equal(keeps(text.replace('before', 'b'), { start: 0, end: 6 }), true);
  // A fence or a comment opened above it would take it in (and all after it), though its text stays where it was.
  assert.equal(keeps(text.replace('before', 'before\n\n~~~')), false);
  assert.equal(keeps(text.replace('before', 'before\n\n<!--')), false);
  assert.equal(keeps(text.replace('before', 'before\n\n```js')), false);
  // Closed again before it: it's still a block of its own.
  assert.equal(keeps(text.replace('before', 'before\n\n```\ncode\n```')), true);
});

test('pasted blocks get lines of their own even as one block; words stay in the line', () => {
  assert.equal(insertMarkdown('abc def', 3, 3, '## Title', true).text, 'abc\n\n## Title\n\n def');
  assert.equal(insertMarkdown('abc def', 3, 3, 'word', false).text, 'abcword def');
  assert.equal(insertMarkdown('one\n\ntwo', 5, 5, '## T', true).text, 'one\n\n## T\n\ntwo');
  assert.equal(insertMarkdown('one\ntwo', 4, 4, '- a', true).text, 'one\n\n- a\n\ntwo');
  const edit = insertMarkdown('', 0, 0, '## T', true);
  assert.deepEqual(edit, { text: '## T', selectionStart: 4, selectionEnd: 4 });
});

test('a mark over several lines goes on each line\'s words, past markers and boxes', () => {
  const text = '- one\n- [ ] two\n> three\n## four';
  assert.deepEqual(wordsOnLines(text, 2, text.length).map(s => text.slice(s.from, s.to)), ['four', 'three', 'two', 'one']);
  assert.deepEqual(wordsOnLines(text, 3, 14).map(s => text.slice(s.from, s.to)), ['tw', 'ne']);
});

test('a link over several lines takes the first line\'s words', () => {
  assert.equal(addLink('one\ntwo', 0, 7, 'https://x.y').text, '[one](https://x.y)\ntwo');
});

test('a line break counts: the places either side of it differ', () => {
  const md = 'one\ntwo';
  assert.equal(shownAt(md, 3, textOfHtml), 3);
  assert.equal(shownAt(md, 4, textOfHtml), 4);
  assert.equal(sourceAt(md, 4, textOfHtml, false), 4);
  assert.equal(sourceAt(md, 3, textOfHtml, true), 3);
});

test('a place after a long link\'s address is found, however long the address', () => {
  const md = `[word](https://example.com/${'a'.repeat(900)}) tail`;
  const at = md.indexOf(' tail');
  assert.equal(shownAt(md, at, textOfHtml), 'word'.length);
  assert.equal(sourceAt(md, 'word '.length, textOfHtml, false), md.indexOf('tail'));
  assert.equal(shownAt(md, md.indexOf('tail'), textOfHtml), 'word '.length);
  assert.equal(sourceAt(md, 'word t'.length, textOfHtml, false), md.indexOf('tail') + 1);
});

test('an edit may change only the blocks it touches, on any page: opening a comment or fence over the rest is caught', () => {
  const text = 'before\n\nafter\n\n- list';
  assert.equal(othersUnchanged(text, text.replace('before', 'before<!--')), false);
  assert.equal(othersUnchanged(text, text.replace('before', 'before\n\n```')), false);
  assert.equal(othersUnchanged(text, text.replace('before', 'before\n\n~~~')), false);
  // Typing, a new block, a block taken out, two blocks joined: only the blocks touched change.
  assert.equal(othersUnchanged(text, text.replace('before', 'before!')), true);
  assert.equal(othersUnchanged(text, text.replace('before', 'before <!-- note -->')), true);
  assert.equal(othersUnchanged(text, text.replace('before', 'before\n\n## new')), true);
  assert.equal(othersUnchanged(text, text.replace('before\n\n', '')), true);
  assert.equal(othersUnchanged(text, text.replace('before\n\nafter', 'beforeafter')), true);
  assert.equal(othersUnchanged(text, text.replace('- list', '- list\n- more')), true);
  // With no kept blocks at all, the edit is still checked.
  assert.equal(editKeepsBlocks([], text, text.replace('before', 'before<!--'), null), false);
  assert.equal(editKeepsBlocks([], text, text.replace('before', 'before!'), null), true);
});

test('blocks pasted in right where the next block starts can\'t take it in: an opened comment or fence is caught', () => {
  const text = 'before\n\nafter';
  // What a paste after "before" makes: the blocks on lines of their own, just ahead of "after".
  const pasted = (/** @type {string} */ md) => insertMarkdown(text, 6, 6, md, true).text;
  assert.equal(pasted('<!--'), 'before\n\n<!--\n\nafter');
  assert.equal(othersUnchanged(text, pasted('<!--')), false);
  assert.equal(othersUnchanged(text, pasted('~~~')), false);
  assert.equal(othersUnchanged(text, pasted('```js')), false);
  assert.equal(othersUnchanged(text, pasted('## Title')), true);
  assert.equal(othersUnchanged(text, pasted('```\ncode\n```')), true);
  // Typing at the start of "after", Shift+Enter there, and Enter splitting it still change only "after".
  assert.equal(othersUnchanged(text, 'before\n\nXafter'), true);
  assert.equal(othersUnchanged(text, 'before\n\n\nafter'), true);
  assert.equal(othersUnchanged(text, 'before\n\naf\n\nter'), true);
});
