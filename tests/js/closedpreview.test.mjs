// Tests for the popup beside a row of Recently closed Agents (src/Termilly.Desktop/wwwroot/js/closedpreview.js).
// Run with: node --test tests/js/closedpreview.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost, made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { HOST, PAGE } = await import(`${js}/protocol.js`);
const { closeAll } = await import(`${js}/popups.js`);
const { groupsHtml, onGroupClick } = await import(`${js}/sidebargroups.js`);
const { GROUP } = await import(`${js}/sidebargrouprules.js`);
const { changedFiles } = await import(`${js}/closedpreview.js`);

let count = 0;
/** One closed agent in the list, under an id of its own. @param {object} [more] */
function closed(more = {}) {
  const id = `p${++count}`;
  groupsHtml();
  hear(JSON.stringify({ type: HOST.history, entries: [{ id, name: 'Search <menu>', profile: 'pwsh', wsName: 'acme-api', cwd: '/r.worktrees/a', worktree: { repo: '/r', path: '/r.worktrees/a', branch: 'a', base: null },
    startedAt: 60_000, closedAt: 1_500_000, agentKind: 'claude', agentSession: `session-${id}`, ...more }] }));
  return id;
}
const rect = { left: 0, right: 300, top: 40, bottom: 64 };
/** A click in a closed agent's row, on its icon or beside it. @param {string} id @param {boolean} icon */
function click(id, icon) {
  const row = { getBoundingClientRect: () => rect, classList: { add() {}, remove() {} } };
  const closest = (/** @type {string} */ sel) => (sel === '.closed-row' ? row : sel === '[data-closed-steps]' || (icon && sel === '[data-closed-preview]') ? { getAttribute: () => id } : null);
  return onGroupClick(/** @type {any} */ ({ target: { closest } }));
}
const popup = () => made.findLast(el => el.className === 'popover closed-preview');
const html = () => popup().innerHTML;
/** A click on one of the popup's buttons. @param {string} act */
const press = act => popup().dispatch('click', { target: { closest: (/** @type {string} */ sel) => (sel === '[data-cp-act]' ? { getAttribute: () => act } : null) } });
const asked = () => sentToHost.filter(m => m.type === PAGE.conversationsPreviewread);
/** @param {object | null} found */
async function answer(found) {
  hear(JSON.stringify({ type: HOST.conversationsPreview, requestId: asked().at(-1)?.requestId, found }));
  await new Promise(resolve => setImmediate(resolve));
}
const FILES = [{ path: 'src/a.js', added: 3, removed: 1 }, { path: 'src/b.js', added: 10, removed: 0 }];
const FOUND = { prompts: 2, prompt: 'add a <menu>', promptAt: 70_000, answer: 'The **menu** is there.', commits: [{ text: 'Menu', at: 80_000, hash: 'abc1234', files: FILES }, { text: 'Lost', at: 90_000, hash: null, files: null }] };

beforeEach(() => {
  closeAll();
  sentToHost.length = 0;
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell' }, { id: 'box', name: 'box', source: 'ssh' }]);
  state.sidebar.groups = { shown: [GROUP.closed], folded: [], hideEmpty: false };
});

test('the icon opens the popup and closes it again; the steps stay folded', () => {
  const id = closed();
  assert.match(groupsHtml(), new RegExp(`data-closed-preview="${id}" role="button" title="Preview"`));

  assert.equal(click(id, true), true);
  assert.match(html(), /Search &lt;menu&gt;.*Closed.*acme-api.*24 min.*Loading…/s);
  assert.match(groupsHtml(), /closed-row previewed/);
  assert.match(groupsHtml(), new RegExp(`data-closed-steps="${id}" aria-expanded="false"`));

  click(id, true);
  assert.doesNotMatch(groupsHtml(), /previewed/);
});

test('a click on the rest of the row folds its steps and opens no popup', () => {
  const id = closed();
  click(id, false);
  assert.match(groupsHtml(), new RegExp(`data-closed-steps="${id}" aria-expanded="true"`));
  assert.equal(asked().length, 0);
});

test('it shows the first prompt, the answer, the commits and the files changed most; read once', async () => {
  const id = closed({ startedBy: { id: 't1', name: 'Main' }, ended: 'merged' });
  click(id, true);
  assert.deepEqual(asked()[0].of, { agent: 'claude', session: `session-${id}`, folder: '/r.worktrees/a', worktree: null, since: null, opened: 60_000 });
  assert.equal(asked()[0].repo, '/r', 'its worktree may be gone');
  await answer(FOUND);
  assert.match(html(), /Merged.*2 files.*\+13.*-1.*First prompt of 2.*add a &lt;menu&gt;.*Answer.*The menu is there\..*<strong>menu<\/strong>.*Key changes.*2 commits.*Menu.*Lost.*Most changed files.*b\.js.*a\.js.*Reopen.*See changes.*Split from Main/s);

  click(id, true);
  click(id, true);
  assert.equal(asked().length, 1);
  assert.match(html(), /Key changes/);
});

test('See changes opens the Git window at the newest commit git has', async () => {
  /** @type {any[]} */
  const opened = [];
  on(EVENTS.openGit, (/** @type {any} */ what) => opened.push(what));
  click(closed(), true);
  await answer(FOUND);
  press('changes');
  assert.deepEqual(opened, [{ folder: '/r', show: 'history', commit: { hash: 'abc1234' } }]);
});

test('Reopen closes the popup and takes the agent out of the closed ones', () => {
  const id = closed({ outputCount: 1 }); // its output is asked for first, so no terminal opens here
  click(id, true);
  press('reopen');
  assert.doesNotMatch(groupsHtml(), new RegExp(`data-closed-preview="${id}"`));
});

test('it says why there is nothing: never asked, not on this computer, on a server', async () => {
  click(closed(), true);
  await answer({ prompts: 0, prompt: null, promptAt: null, answer: null, commits: [] });
  assert.match(html(), /Closed before anything was asked\./);
  assert.doesNotMatch(html(), /See changes/);

  click(closed(), true);
  await answer(null);
  assert.match(html(), /This conversation wasn’t found on this computer\./);

  const before = asked().length;
  click(closed({ profile: 'box' }), true);
  assert.match(html(), /This conversation is on the server\./);
  assert.equal(asked().length, before);
});

test('an answer for one closed meanwhile changes nothing in the popup that is open', async () => {
  const first = closed();
  click(first, true);
  const late = asked().at(-1)?.requestId;
  click(closed({ name: 'Other' }), true);
  hear(JSON.stringify({ type: HOST.conversationsPreview, requestId: late, found: FOUND }));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(html(), /Other.*Loading…/s);
});

test('a file changed by several commits is one, and the most changed comes first', () => {
  const file = (/** @type {string} */ path, /** @type {number} */ added, /** @type {number} */ removed) => ({ path, added, removed });
  assert.deepEqual(changedFiles([{ files: [file('a', 1, 1), file('b', 2, 2)] }, { files: null }, { files: [file('a', 4, 0)] }].map(c => ({ text: '', at: null, hash: null, ...c }))), [file('a', 5, 1), file('b', 2, 2)]);
});

test('an answer in short is its sentences, without headings, tables and code; Show all has them', async () => {
  click(closed(), true);
  await answer({ ...FOUND, answer: '## Done\n\nIt works.\n\n| a | b |\n|---|---|\n\n```js\nrun();\n```\nTry it.' });
  const brief = /cp-short"><p class="cp-clamp">([^]*?)<\/p>/.exec(html())?.[1] ?? '';
  assert.equal(brief.replace(/\s+/g, ' ').trim(), 'It works. Try it.');
  assert.match(html(), /cp-whole[^]*Done[^]*<table[^]*run\(\);/);
});
