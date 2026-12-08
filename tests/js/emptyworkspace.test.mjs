// The page a workspace with no terminals shows (src/Termilly.Desktop/wwwroot/js/emptyworkspace.js): no keys on its
// chips, and only Git (in a repository) and Workspace settings at its foot.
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

const ws = cwd => ({ id: 'w1', name: 'Work', color: 0, cwd, tasks: [] });
const links = html => [...html.matchAll(/data-ew-link="(\w+)"/g)].map(m => m[1]);

test('no chip shows keys, the default shell\'s neither', () => {
  const html = pageHtml(ws(null));
  assert.match(html, /data-ew-profile="pwsh"/);
  assert.doesNotMatch(html, /<kbd|ew-keys/);
});

test('the foot has only Workspace settings outside a repository', () => {
  assert.deepEqual(links(pageHtml(ws('D:/plain'))), ['settings']);
});

test('the foot has Git too in a repository', () => {
  assert.deepEqual(links(pageHtml(ws(REPO))), ['git', 'settings']);
});
