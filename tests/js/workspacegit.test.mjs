// @ts-check
// Tests for which repository a workspace's Git shows and is called by (js/gitstatus.js, js/gitwindow.js): its folder's,
// else the one its terminals work in.
// Run with: node --test tests/js/workspacegit.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
await import(`${js}gitwindow.js`);
const { hostOf } = await import(`${js}workspacetools.js`);

const REPO = 'D:\\code\\app', OTHER = 'D:\\code\\site', PLAIN = 'D:\\code';
const GIT = { kind: 'git' };
const named = (/** @type {any} */ ws) => hostOf('git').name(ws, GIT);
const inRepo = (/** @type {string} */ folder, /** @type {string} */ root, /** @type {string} */ branch) => ({ folder, state: { root, branch, changed: 2 } });

/** A workspace with a terminal in each folder. @param {string | null} cwd @param {(string | object)[]} terminals @returns {any} */
function workspace(cwd, ...terminals) {
  const tabs = terminals.map((t, i) => ({ id: `t${i}`, wsId: 'w', tags: [], profile: 'pwsh', ...(typeof t === 'string' ? { cwd: t } : t) }));
  for (const tab of tabs) state.tabs.set(tab.id, /** @type {any} */ (tab));
  const leaves = tabs.map(tab => ({ kind: 'leaf', tabId: tab.id }));
  const root = leaves.reduce((/** @type {any} */ a, b) => (a ? { kind: 'split', dir: 'row', ratio: 0.5, a, b } : b), null);
  const ws = /** @type {any} */ ({ id: 'w', name: 'Visuals', cwd, root, tools: [GIT] });
  state.workspaces = [ws];
  return ws;
}

beforeEach(() => {
  state.tabs.clear();
  receiveFromHost({ type: 'git:status', states: [inRepo(REPO, REPO, 'feature/a'), inRepo(`${REPO}\\src`, REPO, 'feature/a'), inRepo(OTHER, OTHER, 'main'), { folder: PLAIN, state: null }] });
});

test('Git is called by the branch of the workspace\'s folder, whatever its terminals are in', () => assert.equal(named(workspace(REPO, OTHER)), 'feature/a'));

test('with no repository in the workspace\'s folder, or no folder, it\'s the one its terminals work in', () => {
  assert.equal(named(workspace(PLAIN, REPO, `${REPO}\\src`)), 'feature/a');
  assert.equal(named(workspace(null, REPO, PLAIN)), 'feature/a');
});

test('terminals in different repositories, or on a server, name none', () => {
  assert.equal(named(workspace(PLAIN, REPO, OTHER)), 'Git');
  assert.equal(named(workspace(PLAIN, { cwd: '/srv/app', remote: { git: { root: '/srv/app', branch: 'live' } } })), 'Git');
  assert.equal(named(workspace(null)), 'Git');
});
