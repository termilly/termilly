// @ts-check
// Tests for the branch in the Git page's title bar (js/gitworktrees.js, js/gitwindowparts.js): the worktree shown and its
// branch, each after its mark; the Git window says the same with the terminal's icon.
// Run with: node --test tests/js/gitbranchrow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { ICONS } = await import(`${js}ui.js`);
const { branchHtml } = await import(`${js}gitworktrees.js`);
const { els, placeTabs } = await import(`${js}gitwindowparts.js`);

const BADGE = '<span class="badge"></span>';
const html = (/** @type {object} */ more) => branchHtml({ badge: '', worktree: '', branch: 'agent/fix', distance: '', picks: true, ...more });
/** Whether these stand in the text in this order. @param {string} text @param {string[]} parts */
const inOrder = (text, ...parts) => parts.reduce((at, part) => (at < 0 ? at : text.indexOf(part, at)), 0) >= 0;

test('a worktree a terminal works in: its mark and name, then the branch and its mark', () => {
  assert.ok(inOrder(html({ badge: BADGE, worktree: 'Fix it' }), BADGE, ICONS.worktreeRight, 'Fix it', ICONS.git, 'agent/fix', ICONS.caret));
});

test('a worktree without a terminal is named on the page only', () => {
  const text = html({ worktree: 'agent-fix' });
  assert.ok(inOrder(text, ICONS.worktreeRight, 'agent-fix', ICONS.git, 'agent/fix'));
  assert.match(text, /class="gw-pick-name gw-place-only">agent-fix</);
});

test('the repository\'s own folder has the branch alone, and names are escaped', () => {
  const text = html({ branch: 'a<b', distance: '↑2', picks: false });
  assert.ok(!text.includes(ICONS.worktreeRight) && !text.includes(ICONS.caret));
  assert.ok(inOrder(text, ICONS.git, 'a&lt;b', '↑2'));
});

test('on a page the branch stands in the row of the tabs by its buttons, in the window with its menu', () => {
  const head = els.box.firstElementChild;
  // The page stub has no prepend.
  head.prepend = (/** @type {any[]} */ ...nodes) => { head.append(...nodes); head.children.unshift(...head.children.splice(head.children.length - nodes.length)); };
  placeTabs(true);
  assert.ok(head.children.includes(els.branchEl) && head.children.indexOf(els.branchEl) < head.children.indexOf(els.actionsEl));
  placeTabs(false);
  assert.ok(!head.children.includes(els.branchEl));
});
