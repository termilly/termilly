// Tests for the sizes of names across the app (src/Termilly.Desktop/wwwroot/css): a name in a menu, the notification
// center or To do's list picker is as big as in a title bar and the sidebar, what's said about it is one smaller size,
// and headings over a list are drawn alike.
// Run with: node --test tests/js/fontsizes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../src/Termilly.Desktop/wwwroot/css/', import.meta.url);

/** The rule of a selector that has a line start to itself. @param {string} file @param {string} selector */
async function rule(file, selector) {
  const css = await readFile(new URL(file, root), 'utf8');
  const at = css.search(new RegExp(`^${selector.replace('.', '[.]')} {`, 'm'));
  assert.ok(at >= 0, `${file} ${selector}`);
  return css.slice(at, css.indexOf('}', at));
}

const NAMES = [
  ['panes.css', '.pane-title'], ['sidebar.css', '.tab-row'], ['sidebar.css', '.ws-row'],
  ['menus.css', '.menu-row'], ['inbox.css', '.inbox-title'], ['inbox.css', '.inbox-group-fold'],
  ['todo.css', '.td-tree-row'], ['todo.css', '.td-pick'],
];
const DETAILS = [
  ['panels.css', '.files-ws'], ['menus.css', '.menu-detail'], ['menus.css', '.tp-count'], ['teams.css', '.new-detail'],
  ['teams.css', '.new-note'], ['inbox.css', '.inbox-where'], ['inbox.css', '.inbox-group-count'], ['todo.css', '.td-pick-sub'],
];
const HEADINGS = [['panels.css', '.clips-group'], ['settings.css', '.menu-group'], ['inbox.css', '.inbox-day'], ['sidebar.css', '.dc-head']];

test('names are one size wherever they show', async () => {
  for (const [file, selector] of NAMES) assert.ok((await rule(file, selector)).includes('font-size: var(--title-size);'), selector);
});

test('what’s said about a name is one smaller size', async () => {
  for (const [file, selector] of DETAILS) assert.ok((await rule(file, selector)).includes('font-size: var(--detail-size);'), selector);
});

test('headings over a list are drawn alike, not in capitals', async () => {
  for (const [file, selector] of HEADINGS) {
    const heading = await rule(file, selector);
    for (const part of ['color: var(--muted);', 'font-size: var(--detail-size);', 'font-weight: 500;']) assert.ok(heading.includes(part), `${selector} ${part}`);
    assert.ok(!heading.includes('uppercase') && !heading.includes('letter-spacing'), selector);
  }
});
