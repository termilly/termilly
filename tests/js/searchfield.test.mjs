// Tests for the search's one field (src/Termilly.Desktop/wwwroot/js/searchfield.js, palette.js): the title bar's search
// box in Normal, the search window's own row in Minimal and over another window.
// Run with: node --test tests/js/searchfield.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const page = /** @type {any} */ (globalThis.document);
const layer = page.getElementById('palette-layer');
layer.hidden = true;
const { searchField, searchBox, restSearchField, searchesInBar } = await import(`${js}/searchfield.js`);
const { openPalette, closePalette, isPaletteOpen } = await import(`${js}/palette.js`);
const inBox = () => searchField.parentElement === searchBox || searchField.parentElement?.key === 'search-button';

test('in Normal the field is the title bar’s box, before and while a search is open', () => {
  page.body.dataset.layout = 'normal';
  restSearchField();
  assert.deepEqual([inBox(), searchesInBar(), searchField.placeholder], [true, false, 'Search everything']);
  openPalette({ query: 'cart' });
  assert.deepEqual([inBox(), searchesInBar(), searchField.value], [true, true, 'cart']);
  closePalette();
  assert.deepEqual([inBox(), searchesInBar(), searchField.value, searchField.placeholder], [true, false, '', 'Search everything']);
});

test('typing in the box opens the search with what was typed', () => {
  searchField.value = 'l';
  /** @type {any} */ (searchField).dispatch('input');
  assert.deepEqual([isPaletteOpen(), searchField.value], [true, 'l']);
  closePalette();
});

test('over another window, and in Minimal, the search window has the field itself', () => {
  const all = page.querySelectorAll;
  page.querySelectorAll = (/** @type {string} */ sel) => (sel.startsWith('.modal-layer') ? [{}] : []);
  openPalette();
  assert.deepEqual([inBox(), searchesInBar()], [false, false]);
  page.querySelectorAll = all;
  closePalette();
  assert.equal(inBox(), true);
  page.body.dataset.layout = 'minimal';
  restSearchField();
  openPalette();
  assert.deepEqual([inBox(), searchesInBar()], [false, false]);
  closePalette();
});

test('Enter and Esc belong to the input method while a word is composed', () => {
  page.body.dataset.layout = 'normal';
  restSearchField();
  openPalette({ query: 'に' });
  let taken = 0;
  for (const key of ['Enter', 'Escape']) {
    /** @type {any} */ (searchField).dispatch('keydown', { key, isComposing: true, preventDefault: () => { taken++; } });
  }
  assert.deepEqual([isPaletteOpen(), taken], [true, 0]);
  closePalette();
});
