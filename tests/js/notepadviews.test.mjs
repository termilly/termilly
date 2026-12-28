// Tests for the Notepad's view switches (src/Termilly.Desktop/wwwroot/js/notepadviews.js): their defaults, and the
// Markdown toolbar a page gets from its file, and its view.
// Run with: node --test tests/js/notepadviews.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEW_DEFAULTS, viewOf, isMarkdownFile, isMarkdownPage, markdownForFile, previewWhenMarkdown, mdViewOf, MD_VIEW } from '../../src/Termilly.Desktop/wwwroot/js/notepadviews.js';

test('a page that never set Markdown is plain text', () => {
  assert.equal(VIEW_DEFAULTS.markdown, false);
  assert.equal(viewOf({}, {}, 'markdown'), false);
});

test('the other switches keep their defaults', () => {
  assert.deepEqual(['links', 'wrap', 'numbers', 'highlight'].map(w => viewOf({}, {}, w)), [true, true, false, false]);
});

test('a page set to Markdown is Markdown', () => {
  assert.equal(viewOf({ markdown: true }, {}, 'markdown'), true);
});

test('Markdown is the page\'s own: a new page doesn\'t take it from the last one closed', () => {
  assert.equal(viewOf({}, { markdown: true }, 'markdown'), false);
  assert.equal(viewOf({}, { wrap: false }, 'wrap'), false);
});

test('.md and .markdown files are Markdown, in any case and on any system', () => {
  for (const path of ['notes.md', 'C:\\Docs\\README.MD', '/home/a/x.markdown', 'a.b/c.Markdown']) assert.equal(isMarkdownFile(path), true, path);
  for (const path of ['notes.txt', 'md', 'C:\\x.md\\notes.txt', 'notes.mdx', 'README', '']) assert.equal(isMarkdownFile(path), false, path);
});

test('opening or saving to a Markdown file turns Markdown on; any other file leaves it as it was', () => {
  assert.equal(markdownForFile(undefined, 'a.md'), true);
  assert.equal(markdownForFile(false, 'a.markdown'), true);
  assert.equal(markdownForFile(undefined, 'a.txt'), undefined);
  assert.equal(markdownForFile(true, 'a.txt'), true);
});

test('saving again to the same Markdown file leaves a hidden toolbar hidden; saving to another shows it', () => {
  assert.equal(markdownForFile(false, 'a.md', 'a.md'), false);
  assert.equal(markdownForFile(false, 'b.md', 'a.txt'), true);
});

test('a page is written as Markdown by its toolbar, its view or its file', () => {
  for (const page of [{ markdown: true }, { markdown: false, mdView: MD_VIEW.rich }, { markdown: false, path: 'a.md' }]) assert.equal(isMarkdownPage(page), true);
  for (const page of [null, {}, { path: 'a.txt', mdView: MD_VIEW.source }]) assert.equal(isMarkdownPage(page), false);
});

test('a Markdown page opened from the Files panel shows as Preview; any other page keeps its view', () => {
  const md = { markdown: true };
  previewWhenMarkdown(md);
  assert.equal(mdViewOf(md), MD_VIEW.rich);
  const text = { markdown: undefined };
  previewWhenMarkdown(text);
  assert.equal(text.mdView, undefined);
});
