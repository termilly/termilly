// @ts-check
// Tests for the Changes list's folded sections, kept in the settings (js/gitfolds.js), and Local history, which is in
// the Git window's menu and a tab only while it shows (js/gitwindowparts.js, js/gitwindow.js).
// Run with: node --test tests/js/gitfolds.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { changeItems } = await import(`${js}gitlist.js`);
const { isFolded, toggleFold } = await import(`${js}gitfolds.js`);
const { gw, ui, GIT_TAB } = await import(`${js}gitwindowstate.js`);
const { gitMenu } = await import(`${js}gitwindowparts.js`);
const { isTabShown } = await import(`${js}gitwindowstate.js`);

const file = (/** @type {string} */ path) => ({ path, status: 'M' });
const repo = /** @type {any} */ ({ staged: [], unstaged: [file('a.js')], untracked: [file('b.js')], conflicted: [] });
const rows = () => changeItems().map((/** @type {any} */ i) => i.path ?? i.label);
beforeEach(() => {
  state.settings = /** @type {any} */ ({ ...state.settings, uiState: { gitFolded: null } });
  Object.assign(gw, { repo, server: null, tab: GIT_TAB.changes });
});

test('a section folded stays folded: it is in the settings, which outlive the window and the app', () => {
  assert.deepEqual(rows(), ['Changes', 'a.js', 'Untracked', 'b.js']);
  toggleFold('untracked');
  assert.deepEqual(state.settings.uiState.gitFolded, ['untracked']);
  state.settings = structuredClone(state.settings); // as read again after a restart
  assert.equal(isFolded('untracked'), true);
  assert.deepEqual(rows(), ['Changes', 'a.js', 'Untracked']);
  toggleFold('untracked');
  assert.deepEqual(rows(), ['Changes', 'a.js', 'Untracked', 'b.js']);
});

test('Local history opens from the menu, for a repository on this computer', () => {
  /** @type {string[]} */
  const opened = [];
  ui.switchTab = async (/** @type {string} */ tab) => void opened.push(tab);
  const row = () => gitMenu().find((/** @type {any} */ e) => e.label === 'Local history');
  /** @type {any} */ (row()).action();
  assert.deepEqual(opened, [GIT_TAB.local]);
  gw.server = 'ssh';
  assert.equal(row(), undefined, 'nothing is kept on a server');
  Object.assign(gw, { server: null, repo: null });
  assert.equal(row(), undefined);
});

test('Local history has a tab only while it shows', () => {
  assert.equal(isTabShown(GIT_TAB.local), false);
  gw.tab = GIT_TAB.local;
  assert.equal(isTabShown(GIT_TAB.local), true);
});
