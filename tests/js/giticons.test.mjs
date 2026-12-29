// @ts-check
// Tests for Git's logo and the branch and worktree icons (js/giticons.js): each where it belongs, and the + menu's two
// worktree buttons told apart by three lines and where the arrows point.
// Run with: node --test tests/js/giticons.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const root = new URL('../../src/Termilly.Desktop/wwwroot/', import.meta.url);
const { ICONS } = await import(new URL('js/ui.js', root).href);
const { worktreeIcon } = await import(new URL('js/newmenuicons.js', root).href);

test('the toolbar\'s Git button has the logo the menus have', () => {
  const button = readFileSync(new URL('index.html', root), 'utf8').split('id="git-button"')[1].split('</button>')[0];
  assert.ok(button.includes(ICONS.gitLogo));
});

test('the second worktree button has its arrows to the right, with three lines at the bottom left', () => {
  const [right, pick] = [ICONS.worktreeRight, worktreeIcon('pick')];
  assert.doesNotMatch(pick, /rotate/);
  assert.ok(pick.startsWith(right.slice(0, -'</svg>'.length)));
  const lines = [...pick.slice(right.length - '</svg>'.length).matchAll(/M(\d+) (\d+)h(\d+)v1/g)].map(m => m.slice(1).map(Number));
  assert.equal(lines.length, 3);
  for (const [x, y, width] of lines) assert.ok(x + width < 7 && y > 9);
});

test('Next prompt goes to has the worktree with its arrows to the right, in its menu and on its button', () => {
  const source = readFileSync(new URL('js/nextprompt.js', root), 'utf8');
  assert.equal(source.match(/ICONS\.worktreeRight\b/g)?.length, 2);
  assert.doesNotMatch(source, /ICONS\.worktree\b/);
  assert.doesNotMatch(ICONS.worktreeRight, /rotate/);
});

test('a terminal in a worktree has the worktree\'s mark on its icon\'s corner, another has none', async () => {
  const { worktreeCorner } = await import(new URL('js/worktreeplace.js', root).href);
  const tab = /** @type {any} */ ({ id: 't', wsId: 'w', tags: [], profile: 'claude', cwd: 'D:\\code\\away' });
  const { tabBadgeHtml } = await import(new URL('js/ui.js', root).href);
  assert.equal(worktreeCorner(tab), null);
  assert.doesNotMatch(tabBadgeHtml(tab), /wt-corner|title=/);
  const inWorktree = { ...tab, worktree: { repo: 'D:\\code\\app', path: tab.cwd, branch: 'agent/icons' } };
  const html = tabBadgeHtml(inWorktree, undefined, worktreeCorner(inWorktree));
  assert.ok(html.includes(`<span class="wt-corner">${ICONS.worktreeCorner}</span></span>`));
  assert.match(html, /title="Works in a worktree of its own, on agent\/icons"/);
});

test('the mark is on the terminal\'s icon in the sidebar, no longer at the row\'s end, in whole pixels', () => {
  const sidebar = readFileSync(new URL('js/sidebar.js', root), 'utf8');
  assert.match(sidebar, /tabBadgeHtml\(tab, [^)]*, worktreeCorner\(tab\)\)/);
  assert.doesNotMatch(sidebar, /tabPullChip\(tab\) \|\|/);
  assert.match(ICONS.worktreeCorner, /viewBox="0 0 8 7" width="8" height="7"/);
  assert.doesNotMatch(ICONS.worktreeCorner, /\d\.\d/);
});
