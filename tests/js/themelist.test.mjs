// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEME_FILTER, shownThemes, themeNote, backgroundChanged } from '../../src/Termilly.Desktop/wwwroot/js/themelist.js';

const THEMES = [
  { id: 'dark', name: 'Dark', base: 'dark' },
  { id: 'midnight', name: 'Midnight', base: 'dark', like: 'Dracula' },
  { id: 'paper', name: 'Paper', base: 'light', like: 'Solarized Light' },
  { id: 'mine', name: 'Mine', base: 'light', imported: true },
];
const ids = list => list.map(t => t.id);

test('the filter keeps all, the dark or the light themes, in their order', () => {
  assert.deepEqual(ids(shownThemes(THEMES, THEME_FILTER.all, '')), ['dark', 'midnight', 'paper', 'mine']);
  assert.deepEqual(ids(shownThemes(THEMES, THEME_FILTER.dark, '')), ['dark', 'midnight']);
  assert.deepEqual(ids(shownThemes(THEMES, THEME_FILTER.light, '')), ['paper', 'mine']);
});

test('the search finds a theme by its name or the scheme it is like, whatever the case', () => {
  assert.deepEqual(ids(shownThemes(THEMES, THEME_FILTER.all, 'DRAC')), ['midnight']);
  assert.deepEqual(ids(shownThemes(THEMES, THEME_FILTER.all, ' pap ')), ['paper']);
  assert.deepEqual(ids(shownThemes(THEMES, THEME_FILTER.dark, 'solarized')), []);
});

test('under its name a theme says what it is like, that it is imported, or dark or light', () => {
  assert.deepEqual(THEMES.map(themeNote), ['Dark', 'like Dracula', 'like Solarized Light', 'Imported']);
});

test('the background changed since the picker opened when any of its settings differs, in whatever order they are', () => {
  const opened = { opacity: 100, picture: null, themeGradient: false };
  assert.equal(backgroundChanged(opened, { themeGradient: false, opacity: 100, picture: null }), false);
  assert.equal(backgroundChanged(opened, { ...opened, opacity: 80 }), true);
  assert.equal(backgroundChanged(opened, { ...opened, picture: 'sunset.jpg' }), true);
  assert.equal(backgroundChanged(opened, { ...opened, blur: 4 }), true, 'one it did not have');
});

test('Up and Down step through the themes shown, from the one on; at an end they stay', async () => {
  const { stepTheme } = await import('../../src/Termilly.Desktop/wwwroot/js/themelist.js');
  const ids = ['dark', 'light', 'midnight'];
  assert.equal(stepTheme(ids, 'light', 1), 'midnight');
  assert.equal(stepTheme(ids, 'light', -1), 'dark');
  assert.equal(stepTheme(ids, 'midnight', 1), 'midnight');
  assert.equal(stepTheme(ids, 'dark', -1), 'dark');
  assert.equal(stepTheme(ids, 'paper', 1), 'dark', 'the theme on is filtered out: the first');
  assert.equal(stepTheme(ids, 'paper', -1), 'midnight', 'the theme on is filtered out: Up gives the last');
  assert.equal(stepTheme([], 'dark', 1), null);
});
