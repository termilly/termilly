// @ts-check
// Set aside for later (js/worktreeaside.js): the workspace's menu lists the worktrees set aside there, with what their
// branch held and when; Open forgets one and starts its agent again there. Run with: node --test tests/js/worktreeaside.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { asideMenuItems } = await import(`${js}worktreeaside.js`);

const HOUR_MS = 3_600_000;

/** @param {object} [over] */
const entry = (over = {}) => ({
  repo: '/r', path: '/r.worktrees/notepad-scrollbar', branch: 'agent/notepad-scrollbar', base: null, agent: 'claude', session: 'abc12345-0000',
  title: 'Notepad scrollbar', at: Date.now() - 2 * HOUR_MS, commits: 3, uncommitted: 0, ...over,
});

test('nothing set aside: no rows', () => {
  assert.deepEqual(asideMenuItems(/** @type {any} */ ({ id: 'w', setAside: [] })), []);
  assert.deepEqual(asideMenuItems(/** @type {any} */ ({ id: 'w' })), []);
});

test('a heading, then each worktree by its short name, with what it held and when', () => {
  const rows = asideMenuItems(/** @type {any} */ ({ id: 'w', setAside: [entry(), entry({ path: '/r.worktrees/count', branch: 'agent/count-circles-title', commits: 1, uncommitted: 2, at: Date.now() })] }));
  assert.equal(rows[0].label, 'Set aside');
  assert.equal(rows[0].heading, true);
  assert.deepEqual(rows.slice(1).map(r => [r.label, r.hint]), [
    ['notepad-scrollbar', '3 commits · 2 h ago'],
    ['count-circles-title', '1 commit, 2 files not committed · just now'],
  ]);
  assert.match(rows[1].title ?? '', /Claude again/);
});
