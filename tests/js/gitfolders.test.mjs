// @ts-check
// Tests for the Git window's Changes list under its folders (js/gitfolders.js, js/gitlist.js), the name before its
// folder over a diff, and the commit box that stays open under the pointer (js/gitwrite.js).
// Run with: node --test tests/js/gitfolders.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { byFolder, splitPath, startsFolder, folderHtml, diffPathHtml } = await import(`${js}gitfolders.js`);
const { changeItems, fileRowHtml } = await import(`${js}gitlist.js`);
const { gw } = await import(`${js}gitwindowstate.js`);
const { wireCommitBox } = await import(`${js}gitwrite.js`);

const file = (/** @type {string} */ path) => ({ path, status: 'M' });
const paths = (/** @type {any[]} */ files) => files.map(f => f.path);

test('a path is its folder and its name', () => {
  assert.deepEqual(splitPath('src/js/a.js'), { dir: 'src/js', name: 'a.js' });
  assert.deepEqual(splitPath('a.js'), { dir: '', name: 'a.js' });
});

test('files of one folder stand together, the top folder\'s own first', () => {
  const files = ['src/a.js', 'src/deep/b.js', 'src/c.js', 'z.md'].map(file);
  assert.deepEqual(paths(byFolder(files)), ['z.md', 'src/a.js', 'src/c.js', 'src/deep/b.js']);
});

test('the list\'s rows are in the order drawn, so the arrows go down it', () => {
  gw.repo = /** @type {any} */ ({ staged: [file('src/a.js')], unstaged: ['src/a.js', 'src/deep/b.js', 'src/c.js', 'z.md'].map(file), untracked: [], conflicted: [] });
  const items = changeItems();
  assert.deepEqual(items.map((/** @type {any} */ i) => i.path ?? i.label), ['Staged', 'src/a.js', 'Changes', 'z.md', 'src/a.js', 'src/c.js', 'src/deep/b.js']);
  const heads = items.filter((/** @type {any} */ item, /** @type {number} */ i) => item.path && startsFolder(item, items[i - 1])).map((/** @type {any} */ i) => i.path);
  assert.deepEqual(heads, ['src/a.js', 'src/a.js', 'src/deep/b.js'], 'each section says its folders again, none for the top one');
});

test('a folder\'s line is no row: a click or an arrow never lands on it', () => {
  const html = folderHtml('src/<b>');
  assert.doesNotMatch(html, /cw-row|data-i/);
  assert.ok(html.includes('src/&lt;b&gt;'));
});

test('a row says its whole path and what happened to it to a screen reader: the folder\'s line isn\'t part of it', () => {
  const html = fileRowHtml(/** @type {any} */ ({ kind: 'file', side: 'unstaged', path: 'src/a.js', status: 'M' }), 0);
  assert.match(html, /role="option"[^>]* aria-label="src\/a\.js, Modified"/);
});

test('over a diff the name comes before its folder, and the whole path on hover', () => {
  const html = diffPathHtml('src/js/a.js');
  assert.match(html, /title="src\/js\/a\.js"/);
  assert.ok(html.indexOf('a.js</b>') < html.indexOf('src/js</bdi>'));
  assert.doesNotMatch(diffPathHtml('a.js'), /<bdi/);
});

test('a renamed file has its new name over its diff, then where it was', () => {
  const text = diffPathHtml('b.js', 'src/a.js').replace(/<[^>]+>/g, '|');
  assert.match(text, /^\|+b\.js\|+from src\/a\.js\|+$/);
  const moved = diffPathHtml('lib/a.js', 'src/a.js').replace(/<[^>]+>/g, '|');
  assert.match(moved, /^\|+a\.js\|+lib, from src\/a\.js\|+$/, 'and the folder it went to');
  const row = fileRowHtml(/** @type {any} */ ({ kind: 'file', side: 'staged', path: 'lib/a.js', oldPath: 'src/a.js', status: 'R' }), 0);
  assert.match(row, /aria-label="lib\/a\.js, Renamed, from src\/a\.js"/);
});

test('pressing All changes or Commit keeps the message\'s focus, so the box doesn\'t fold before the click', () => {
  /** @type {Record<string, (e: any) => void>} */
  const on = {};
  let focused = 0;
  const message = { focus: () => focused++ };
  const box = /** @type {any} */ ({ addEventListener: (/** @type {string} */ t, /** @type {any} */ f) => { on[t] = f; }, querySelector: () => message });
  wireCommitBox(box, () => null);
  const press = (/** @type {string} */ part) => {
    let kept = false;
    on.mousedown({ target: { closest: (/** @type {string} */ q) => (q.includes(part) ? {} : null) }, preventDefault: () => { kept = true; } });
    return kept;
  };
  assert.equal(press('message'), false, 'the message takes its own press: the caret goes where pressed');
  assert.equal(press('label'), true);
  assert.equal(focused, 0);
  assert.equal(press('nothing'), true, 'the box around it');
  assert.equal(focused, 1);
});
