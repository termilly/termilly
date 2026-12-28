// @ts-check
// Tests for the bar over a file's diff in the Git window, which folds it (js/gitfilebar.js), and which commits History
// lists: a menu beside the search (js/githistory.js, js/gitloaders.js).
// Run with: node --test tests/js/gitfilebar.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { wired, menuShape, clickMenuRow, closeMenus } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { fileBarHtml, barClicked } = await import(`${js}gitfilebar.js`);
const { history, historyBarHtml, refChips } = await import(`${js}githistory.js`);
const { gw, ui, GIT_TAB } = await import(`${js}gitwindowstate.js`);
await import(`${js}gitloaders.js`);

afterEach(() => {
  closeMenus();
  Object.assign(history, { all: false, path: null });
});

test('a file\'s bar says whether it is folded, to the eye and to a screen reader', () => {
  assert.match(fileBarHtml({ path: 'src/a.js' }), /^<div class="gw-diff-head"><button class="gw-fold" aria-expanded="true"/);
  assert.match(fileBarHtml({ path: 'src/a.js' }), /aria-label="Changes in a\.js"/, 'which file, too');
  assert.match(fileBarHtml({ path: 'src/a.js', folded: true }), /^<div class="gw-diff-head shut"><button class="gw-fold" aria-expanded="false"/);
});

test('a click on the bar folds the file; on Wrap, or on the bar of a conflict, it doesn\'t', () => {
  const bar = (/** @type {boolean} */ folds) => ({ querySelector: () => (folds ? {} : null) });
  const click = (/** @type {any} */ on, /** @type {string | null} */ button) => barClicked(/** @type {any} */ ({ target: {
    closest: (/** @type {string} */ q) => (q === 'button' ? button && { matches: (/** @type {string} */ s) => s === button } : on),
  } }));
  const folding = bar(true);
  assert.equal(click(folding, null), folding);
  assert.equal(click(folding, '.gw-fold'), folding);
  assert.equal(click(folding, '[data-gw-wrap]'), null);
  assert.equal(click(bar(false), null), null);
});

test('History lists the current branch\'s commits until All branches is picked, and starts again then', () => {
  /** @type {string[]} */
  const opened = [];
  ui.switchTab = async (/** @type {string} */ tab) => void opened.push(tab);
  Object.assign(gw, { tab: GIT_TAB.changes, commits: [{ hash: 'a' }] });
  const button = wired('gitwindowparts.js', '.gw-scope', 'click');
  button.dispatch('click', {});
  assert.deepEqual(menuShape(), ['*Current branch', 'All branches']);
  clickMenuRow('Current branch');
  assert.deepEqual([history.all, gw.commits.length], [false, 1], 'the one it has loads nothing again');
  button.dispatch('click', {});
  clickMenuRow('All branches');
  assert.deepEqual([history.all, gw.commits.length, opened], [true, 0, [GIT_TAB.history]]);
});

test('History has a bar only while it is one path\'s', () => {
  assert.equal(historyBarHtml(), '');
  history.path = 'src/<a>.js';
  assert.match(historyBarHtml(), /History of src\/&lt;a&gt;\.js<\/span><button [^>]*data-history-whole/);
});

test('the newest commit says HEAD: its branch is named in the title bar', () => {
  assert.match(refChips(['HEAD -> main', 'dev']), /title="The checked-out branch, main">HEAD<\/span><span class="gw-ref">dev/);
});
