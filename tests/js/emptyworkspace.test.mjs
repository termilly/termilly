// The page a workspace with no terminals shows (src/Termilly.Desktop/wwwroot/js/emptyworkspace.js): no keys on its
// chips; at its foot Git and the worktrees switch (in a repository) and Workspace settings, and with worktrees on the
// branch they start from.
// Run with: node --test tests/js/emptyworkspace.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { pageHtml } = await import(`${js}emptyworkspace.js`);

const REPO = 'D:/repo';
state.profiles = [
  { id: 'pwsh', name: 'PowerShell', icon: 'pwsh' },
  { id: 'claude', name: 'Claude Code', icon: 'claude', startCommand: 'claude' },
  { id: 'optiplex', name: 'optiplex', icon: 'ssh', source: 'ssh' },
];
state.settings.shells.defaultProfile = 'pwsh';
receiveFromHost({ type: 'git:status', states: [{ folder: REPO, state: { root: REPO, branch: 'main' } }] });

const ws = (cwd, more = {}) => ({ id: 'w1', name: 'Work', color: 0, cwd, tasks: [], ...more });
const links = html => [...html.matchAll(/data-ew-link="([\w-]+)"/g)].map(m => m[1]);

test('no chip shows keys, the default shell\'s neither', () => {
  const html = pageHtml(ws(null));
  assert.match(html, /data-ew-profile="pwsh"/);
  assert.doesNotMatch(html, /<kbd|ew-keys/);
});

test('the page always says the folder terminals open in, the user\'s own when the workspace has none', () => {
  const sub = html => /<div class="ew-sub">(.*?)<\/div>/.exec(html)?.[1];
  assert.equal(sub(pageHtml(ws(null))), 'Your user folder');
  assert.equal(sub(pageHtml(ws('D:/plain'))), 'D:/plain');
  assert.equal(sub(pageHtml(ws(REPO))), 'D:/repo · main');
});

test('the foot has only Workspace settings outside a repository', () => {
  assert.deepEqual(links(pageHtml(ws('D:/plain'))), ['settings']);
});

test('the foot has Git and the worktrees switch too in a repository', () => {
  assert.deepEqual(links(pageHtml(ws(REPO))), ['git', 'worktrees', 'settings']);
});

test('with worktrees on, the switch is on and the branch they start from follows it', () => {
  const html = pageHtml(ws(REPO, { agentsWorkIn: 'worktree' }));
  assert.deepEqual(links(html), ['git', 'worktrees', 'start-branch', 'settings']);
  assert.match(html, /role="switch" aria-checked="true"/);
  assert.match(html, /<span>main<\/span>/, 'the branch checked out, when none is named');
  assert.match(pageHtml(ws(REPO, { agentsWorkIn: 'worktree', worktreesFrom: 'develop' })), /<span>develop<\/span>/);
});

test('worktrees on outside a repository: only the switch, to turn them off', () => {
  assert.deepEqual(links(pageHtml(ws('D:/plain', { agentsWorkIn: 'worktree' }))), ['worktrees', 'settings']);
});

test('a team run\'s or another computer\'s workspace has no switch', () => {
  assert.deepEqual(links(pageHtml(ws(REPO, { team: 't1' }))), ['git', 'settings']);
});
