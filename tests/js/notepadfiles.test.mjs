// @ts-check
// Tests for the Notepad's pages of files (js/notepadfiles.js).
// Run with: node --test tests/js/notepadfiles.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { pageOfFile, readAgain, unsaved, putCaretOn } = await import('../../src/Termilly.Desktop/wwwroot/js/notepadfiles.js');
const page = (/** @type {any} */ more = {}) => ({ id: 'p', name: 'plan.md', path: 'D:\\shop\\plan.md', text: 'one\ntwo', saved: 'one\ntwo', ...more });

test('a file has one page, however its slashes are written', () => {
  const pages = [page({ id: 'note', path: null }), page()];
  assert.equal(pageOfFile(pages, 'D:/shop/plan.md')?.id, 'p');
  assert.equal(pageOfFile(pages, 'D:\\shop\\plans.md'), null);
});

test('a page takes what is in its file now, and its line ends', () => {
  const p = page();
  assert.equal(readAgain(p, 'one\r\nthree'), true);
  assert.deepEqual([p.text, p.saved, p.crlf, unsaved(p)], ['one\nthree', 'one\nthree', true, false]);
  assert.equal(readAgain(p, 'one\r\nthree'), false);
});

test('one with changes that aren’t saved keeps them', () => {
  const p = page({ text: 'mine' });
  assert.equal(readAgain(p, 'theirs'), false);
  assert.deepEqual([p.text, p.saved], ['mine', 'one\ntwo']);
});

test('the caret goes to the start of a line, the last one for a line past the end', () => {
  const p = page();
  putCaretOn(p, 2);
  assert.deepEqual([p.caret, p.caretEnd], [4, 4]);
  putCaretOn(p, 1);
  assert.equal(p.caret, 0);
  putCaretOn(p, 99);
  assert.equal(p.caret, 4);
});
