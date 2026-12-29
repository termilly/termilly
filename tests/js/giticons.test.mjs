// @ts-check
// Tests for Git's logo and the branch and worktree icons (js/giticons.js): each where it belongs, and the + menu's two
// worktree buttons told apart by three lines.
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

test('the second worktree button is the first with three lines at the bottom right', () => {
  const [here, pick] = [worktreeIcon('here'), worktreeIcon('pick')];
  assert.ok(pick.startsWith(here.slice(0, -'</svg>'.length)));
  const lines = [...pick.slice(here.length - '</svg>'.length).matchAll(/M(\d+) (\d+)h(\d+)v1/g)].map(m => m.slice(1).map(Number));
  assert.equal(lines.length, 3);
  for (const [x, y] of lines) assert.ok(x > 8 && y > 8);
});

test('a terminal in a worktree has the worktree\'s mark on its row, another has none', async () => {
  const { worktreeMarkHtml } = await import(new URL('js/worktreeplace.js', root).href);
  const tab = /** @type {any} */ ({ id: 't', wsId: 'w', tags: [], profile: 'claude', cwd: 'D:\\code\\away' });
  assert.equal(worktreeMarkHtml(tab), '');
  assert.ok(worktreeMarkHtml({ ...tab, worktree: { repo: 'D:\\code\\app', path: tab.cwd, branch: 'agent/icons' } }).includes(ICONS.worktreeMark));
});
