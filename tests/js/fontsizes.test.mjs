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
  const at = css.search(new RegExp(`^${selector.replaceAll('.', '[.]')} {`, 'm'));
  assert.ok(at >= 0, `${file} ${selector}`);
  return css.slice(at, css.indexOf('}', at));
}

const NAMES = [
  ['panes.css', '.pane-title'], ['sidebar.css', '.tab-row'], ['sidebar.css', '.ws-row'],
  ['menus.css', '.menu-row'], ['inbox.css', '.inbox-title'], ['inbox.css', '.inbox-group-fold'],
  ['todo.css', '.td-tree-row'], ['todo.css', '.td-pick'], ['todo.css', '.td-task'], ['panels.css', '.files-item'], ['panels.css', '.clip-text'],
];
const DETAILS = [
  ['panels.css', '.files-ws'], ['menus.css', '.menu-detail'], ['menus.css', '.tp-count'], ['teams.css', '.new-detail'],
  ['teams.css', '.new-note'], ['inbox.css', '.inbox-where'], ['inbox.css', '.inbox-group-count'], ['todo.css', '.td-pick-sub'], ['todo.css', '.td-where'], ['panels.css', '.clip-meta'],
];
const HEADINGS = [['panels.css', '.clips-group'], ['settings.css', '.menu-group'], ['inbox.css', '.inbox-day'], ['sidebar.css', '.dc-head'], ['todo.css', '.td-group'], ['todo.css', '.td-fold']];

test('names are one size wherever they show', async () => {
  for (const [file, selector] of NAMES) assert.ok((await rule(file, selector)).includes('font-size: var(--title-size);'), selector);
});

/** Titles, computers and one with news are 600; the one in use is 400 (shade sets it apart). */
const BOLD = [
  ['panes.css', '.pane-title'], ['sidebar.css', '.side-head'], ['sidebar.css', '.mc-row, .mc-row:hover'], ['sidebar.css', '.tab-row.unread .name'],
  ['inbox.css', '.inbox-item.unread .inbox-title .name'],
];
const REGULAR = [['sidebar.css', '.mc-row.offline'], ['todo.css', '.td-tree-row.on > .td-tree-name']];

test('titles, computers and news are 600, an offline computer and the one in use 400', async () => {
  for (const [file, selector] of BOLD) assert.ok((await rule(file, selector)).includes('font-weight: var(--weight-strong);'), selector);
  for (const [file, selector] of REGULAR) assert.ok((await rule(file, selector)).includes('font-weight: var(--weight-text);'), selector);
});

/** The places a third weight is drawn: a workspace, between its computer (600) and its terminals (400), and the
    notification center's groups, over their rows (400, 600 with news). */
const WORKSPACE = '.ws-row:not(.mc-row) { color: var(--text); font-weight: var(--weight-medium); }';
const INBOX_GROUP = 'color: var(--text); font-size: var(--title-size); font-weight: var(--weight-medium);';
/** @type {Record<string, string>} */
const MEDIUM = { 'sidebar.css': WORKSPACE, 'inbox.css': INBOX_GROUP };

test('a workspace is 500, between its computer and its terminals', async () => {
  assert.ok((await readFile(new URL('sidebar.css', root), 'utf8')).includes(`\n${WORKSPACE}`));
});

test('a notification group is 500, as a workspace is', async () => {
  assert.ok((await rule('inbox.css', '.inbox-group-fold')).includes(INBOX_GROUP));
});

test('no other weight is drawn, and none is written as a number: the Weight sliders move them all', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const dir = new URL('../../src/Termilly.Desktop/wwwroot/css/', import.meta.url);
  for (const file of (await readdir(dir)).filter(f => f.endsWith('.css'))) {
    // Written as font-weight, or as the font shorthand's leading number (font: 600 12px ...).
    const text = await readFile(new URL(file, dir), 'utf8');
    const odd = (file in MEDIUM ? text.replace(MEDIUM[file], '') : text)
      .match(/font-weight:\s*(?!\s|var\(--weight-(?:text|strong)\)|inherit\b)[^;}]+|[;{ ]font:\s*(?!\s|inherit\b|var\(--weight-(?:text|strong)\) )[^;}]+/g);
    assert.equal(odd, null, file);
  }
});

test('what’s said about a name is one smaller size', async () => {
  for (const [file, selector] of DETAILS) assert.ok((await rule(file, selector)).includes('font-size: var(--detail-size);'), selector);
});

test('headings over a list are drawn alike, not in capitals', async () => {
  for (const [file, selector] of HEADINGS) {
    const heading = await rule(file, selector);
    for (const part of ['color: var(--muted);', 'font-size: var(--detail-size);', 'font-weight: var(--weight-text);']) assert.ok(heading.includes(part), `${selector} ${part}`);
    assert.ok(!heading.includes('uppercase') && !heading.includes('letter-spacing'), selector);
  }
});

test('the status bar’s model is as the terminal’s title: 600, and bright only in the terminal in use', async () => {
  assert.ok((await rule('statusbar.css', '.pane-statusbar')).includes('font-size: var(--detail-size);'));
  const model = await rule('statusbar.css', '.sb-item b');
  assert.ok(model.includes('font-weight: var(--weight-strong);') && !model.includes('color:'));
  assert.ok((await rule('statusbar.css', '.pane.focused .sb-model b')).includes('color: var(--text);'));
});

test('the status bar’s state is 400, and bright in every terminal', async () => {
  const state = await rule('statusbar.css', '.sb-state');
  assert.ok(state.includes('color: var(--text);') && state.includes('font-weight: var(--weight-text);'));
});
