// Tests for the steps under an agent in Recently closed Agents (src/Termilly.Desktop/wwwroot/js/closedsteps.js), and for
// what a closing terminal keeps for them (js/closedorigin.js).
// Run with: node --test tests/js/closedsteps.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
const { state } = await import(`${js}/store.js`);
const { HOST, PAGE } = await import(`${js}/protocol.js`);
const { AGENT_STATE } = await import(`${js}/constants.js`);
const { groupsHtml, onGroupClick, closedMenuItems } = await import(`${js}/sidebargroups.js`);
const { GROUP } = await import(`${js}/sidebargrouprules.js`);
const { startedByOf, terminalsOf, endedAs, ENDED } = await import(`${js}/closedorigin.js`);

let made = 0;
/** One closed agent in the list, under an id of its own. @param {object} [more] */
function closed(more = {}) {
  const id = `c${++made}`;
  groupsHtml();
  hear(JSON.stringify({ type: HOST.history, entries: [{ id, name: 'Search menu', profile: 'pwsh', wsName: 'acme-api', closedAt: 5000, startedAt: 1000, agentKind: 'claude', agentSession: `session-${id}`, ...more }] }));
  return id;
}
/** @param {string} id */
const clickRow = id => onGroupClick(/** @type {any} */ ({ target: { closest: (/** @type {string} */ sel) => (sel === '[data-closed-steps]' || sel === '[data-group-closed]' ? { getAttribute: () => id } : null) } }));
const asked = () => sentToHost.filter(m => m.type === PAGE.conversationsStepsread);
/** @param {object[] | null} steps @param {number} [total] */
async function answer(steps, total = steps?.length) {
  hear(JSON.stringify({ type: HOST.conversationsSteps, requestId: asked().at(-1)?.requestId, found: steps && { steps, total } }));
  await new Promise(resolve => setImmediate(resolve));
}
const steps = () => [...groupsHtml().matchAll(/<div class="closed-step ([\w ]+)">(?:<span class="closed-step-dot (\w+)"><\/span>)?<span class="closed-step-text"[^>]*>([^<]*)</g)].map(m => `${m[2] ?? '-'}: ${m[3]}`);

beforeEach(() => {
  sentToHost.length = 0;
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell' }, { id: 'box', name: 'box', source: 'ssh' }]);
  state.sidebar.groups = { shown: [GROUP.closed], folded: [], hideEmpty: false };
});

test('a click on a closed agent\'s row shows where it came from, its prompts, commits and stops, and how it ended; again hides them', async () => {
  const id = closed({ startedBy: { id: 't1', name: 'Main <Builder>', since: 900 }, ended: ENDED.merged, worktree: { repo: '/r', path: '/r.worktrees/a', branch: 'a', base: null } });
  assert.deepEqual(steps(), []);
  assert.equal(asked().length, 0, 'nothing is read until a row is opened');
  assert.match(groupsHtml(), /acme-api/);

  assert.equal(clickRow(id), true);
  assert.deepEqual(steps(), ['from: Split from Main &lt;Builder&gt;', '-: Loading…', 'merged: Merged']);
  assert.deepEqual(asked()[0].of, { agent: 'claude', session: `session-${id}`, folder: '/r.worktrees/a', worktree: null, since: 900, opened: 1000 });
  await answer([{ kind: 'prompt', text: 'add a <menu>', at: 1000 }, { kind: 'commit', text: 'Search: a menu', at: 2000 }, { kind: 'stopped', text: '', at: 3000 }, { kind: 'prompt', text: '', at: 3500 }]);
  assert.deepEqual(steps(), ['from: Split from Main &lt;Builder&gt;', 'prompt: Add a &lt;menu&gt;', 'commit: Search: a menu', 'stopped: You stopped it', 'prompt: A picture', 'merged: Merged']);
  assert.match(groupsHtml(), /closed-row open/);
  assert.doesNotMatch(groupsHtml(), /acme-api/, 'its name has the room while it is open');

  clickRow(id);
  assert.deepEqual(steps(), []);
  clickRow(id);
  assert.equal(asked().length, 1, 'read once');
  assert.equal(steps().length, 6);
});

test('only an agent closed before entries kept who started it is taken for a copy by its folder', () => {
  const worktree = { repo: '/r', path: '/w', branch: 'a', base: null };
  clickRow(closed({ worktree }));
  assert.equal(asked().at(-1)?.of.worktree, '/w');
  clickRow(closed({ worktree, startedBy: null }));
  assert.equal(asked().at(-1)?.of.worktree, null, 'one reopened in a new worktree keeps its earlier steps');
});

test('a click on the row doesn\'t reopen the agent; it has no arrow, and says whether it is open', () => {
  const id = closed();
  clickRow(id);
  assert.equal(sentToHost.some(m => m.type === PAGE.historyDelete), false);
  assert.match(groupsHtml(), new RegExp(`data-group-closed="${id}" data-closed-steps="${id}" aria-expanded="true"`));
  assert.doesNotMatch(groupsHtml(), /win-fold/);
  clickRow(id);
  assert.match(groupsHtml(), new RegExp(`data-closed-steps="${id}" aria-expanded="false"`));
});

test('Reopen is the last line under an open row, and on its right-click', () => {
  const id = closed({ outputCount: 1 }); // its output is asked for first, so no terminal opens here
  assert.doesNotMatch(groupsHtml(), /data-group-reopen/);
  clickRow(id);
  assert.match(groupsHtml(), new RegExp(`<button class="closed-step reopen" data-group-reopen="${id}"><span class="closed-step-text">Reopen</span></button></div>`));
  assert.deepEqual(closedMenuItems(id).map(i => /** @type {any} */ (i).label), ['Reopen']);
  const click = { target: { closest: (/** @type {string} */ sel) => (sel === '[data-group-reopen]' ? { getAttribute: () => id } : null) } };
  assert.equal(onGroupClick(/** @type {any} */ (click)), true);
  assert.doesNotMatch(groupsHtml(), new RegExp(`data-group-closed="${id}"`), 'it leaves the closed ones');
});

test('its steps start where a child terminal\'s row does, and its row only changes colour under the pointer', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`../../src/Termilly.Desktop/wwwroot/css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [groups, slider] = await Promise.all(['sidebargroups.css', 'sidebarslider.css'].map(css));
  // A child's icon starts 50px in: 12px wide in the tree, 14px with one workspace shown. Its name is 6px and 5px after it.
  assert.match(groups, /\.tab-row\.sg-row\.worker-row \{ padding-left: 50px; \}/);
  assert.match(groups, /\.closed-steps \{ --step-line: 56px; --step-text: 68px;/);
  assert.match(slider, /\.closed-steps \{ --step-line: 57px; --step-text: 69px;/);
  assert.match(groups, /\.tab-row\.closed-row:hover, \.closed-step\.member:hover \{ background: none; color: var\(--text\); \}/);
});

test('a long one lists its newest steps, and how many came before', async () => {
  clickRow(closed());
  await answer(Array.from({ length: 23 }, (_, i) => ({ kind: 'prompt', text: `p${i}`, at: i })));
  assert.deepEqual(steps().slice(0, 2), ['-: 3 earlier', 'prompt: P3']);
  assert.deepEqual(steps().slice(-2), ['prompt: P22', 'closed: Closed']);
  clickRow(closed());
  await answer(Array.from({ length: 200 }, (_, i) => ({ kind: 'prompt', text: `p${i}`, at: i })), 250);
  assert.equal(steps()[0], '-: 230 earlier', 'those the host left out count too');
});

test('one that isn\'t on this computer says so, and is looked for again when opened again; a server\'s isn\'t asked for', async () => {
  const id = closed({ ended: ENDED.unchanged });
  clickRow(id);
  await answer(null);
  assert.deepEqual(steps(), ['-: conversation not found on this computer', 'unchanged: Closed with no changes']);
  clickRow(id);
  clickRow(id);
  assert.equal(asked().length, 2);
  clickRow(closed({ profile: 'box' }));
  assert.deepEqual(steps(), ['-: conversation is on the server', 'closed: Closed']);
  assert.equal(asked().length, 2);
});

test('the agents a closed one started are under it by time, each opened by its own row; its own row isn’t opened by it', async () => {
  groupsHtml();
  const kept = (/** @type {string} */ id, /** @type {object} */ more) => ({ id, name: id, profile: 'pwsh', closedAt: 9000, startedAt: 1000, agentKind: 'claude', agentSession: `session-${id}`, ...more });
  hear(JSON.stringify({ type: HOST.history, entries: [
    kept('lead', { terminals: ['t0', 't1'] }),
    kept('second', { startedAt: 3000, startedBy: { id: 't1', name: 'lead' }, terminals: ['t2'], ended: ENDED.merged }),
    kept('first', { startedAt: 2000, startedBy: { id: 't0', name: 'lead' }, terminals: ['t3'] }),
    kept('deep', { startedBy: { id: 't2', name: 'second' }, terminals: ['t4'] }),
    kept('shell', { agentSession: undefined, startedBy: { id: 't1', name: 'lead' } }),
    kept('other', { startedBy: { id: 't9', name: 'gone' } })] }));
  const under = () => [...groupsHtml().matchAll(/class="closed-step member( open)?" data-group-closed="(\w+)"/g)].map(m => m[2] + (m[1] ?? ''));
  assert.deepEqual(under(), []);
  clickRow('lead');
  await answer([{ kind: 'prompt', text: 'before', at: 1500 }, { kind: 'prompt', text: 'between', at: 2500 }]);
  assert.deepEqual(under(), ['first', 'second']);
  const html = groupsHtml(), at = ['Before', 'member" data-group-closed="first', 'Between', 'member" data-group-closed="second'].map(s => html.indexOf(s));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));

  clickRow('lead>second');
  await answer([{ kind: 'prompt', text: 'its own', at: 3100 }]);
  assert.deepEqual(under(), ['first', 'second open', 'deep']);
  assert.match(groupsHtml(), /Its own/);
  assert.doesNotMatch(groupsHtml(), /Split from/, 'under the one that started it');
  assert.equal((groupsHtml().match(/closed-row open/g) ?? []).length, 1, 'only the lead’s row');
  clickRow('lead');
  assert.deepEqual(under(), []);
});

test('an agent that started one it came from itself doesn’t go round', () => {
  groupsHtml();
  const kept = (/** @type {string} */ id, /** @type {string} */ own, /** @type {string} */ from) => ({ id, name: id, profile: 'pwsh', closedAt: 9000, startedAt: 1000, agentKind: 'claude', agentSession: `session-${id}`, earlier: own, startedBy: { id: from, name: 'x' } });
  hear(JSON.stringify({ type: HOST.history, entries: [kept('ring1', 'a', 'b'), kept('ring2', 'b', 'a')] }));
  clickRow('ring1');
  clickRow('ring1>ring2');
  assert.equal((groupsHtml().match(/closed-step member/g) ?? []).length, 1);
});

test('a closing terminal keeps which terminals it was, for what it started then', () => {
  assert.deepEqual(terminalsOf(/** @type {any} */ ({ id: 'now' })), ['now']);
  assert.deepEqual(terminalsOf(/** @type {any} */ ({ id: 'now', wasTerminals: ['then'] })), ['then', 'now']);
});

test('what a closing terminal keeps: who started it, with when its own chat began for a copy', () => {
  const tab = (/** @type {object} */ more) => /** @type {any} */ ({ id: 'x', wsId: 'w', profile: 'pwsh', name: 'x', ...more });
  state.tabs = new Map([['lead', tab({ id: 'lead', name: 'Lead' })]]);
  assert.deepEqual(startedByOf(tab({ startedFrom: { parent: 'gone', name: 'Then', at: 7, knows: 'conversation' } })), { id: 'gone', name: 'Then', since: 7 });
  assert.deepEqual(startedByOf(tab({ startedFrom: { parent: 'gone', name: 'Then', at: 7, knows: 'prompt' } })), { id: 'gone', name: 'Then' });
  assert.deepEqual(startedByOf(tab({ worker: { parent: 'lead' } })), { id: 'lead', name: 'Lead' });
  assert.deepEqual(startedByOf(tab({ startedBy: { id: 'a', name: 'Before' } })), { id: 'a', name: 'Before' }, 'one reopened keeps it');
  assert.equal(startedByOf(tab({ openedBy: 'My phone' })), null, 'a paired device is no terminal');
});

test('what a closing terminal keeps: how it ended', () => {
  const work = (/** @type {number} */ commits, /** @type {number} */ uncommitted) => /** @type {any} */ ({ commits, uncommitted });
  const wt = { repo: '/r', path: '/w', branch: 'b' };
  assert.equal(endedAs(/** @type {any} */ ({ worktree: { ...wt, merged: { commit: 'c' } } }), null), ENDED.merged);
  assert.equal(endedAs(/** @type {any} */ ({ worker: { state: 'done', report: 'did it' } }), null), ENDED.reported);
  assert.equal(endedAs(/** @type {any} */ ({ worktree: wt }), work(0, 0)), ENDED.unchanged);
  assert.equal(endedAs(/** @type {any} */ ({ worktree: wt }), work(0, 2)), null);
  assert.equal(endedAs(/** @type {any} */ ({ worktree: wt }), null), null, 'not looked at: nothing is claimed');
  assert.equal(endedAs(/** @type {any} */ ({ worktree: wt, agent: { state: AGENT_STATE.working } }), work(0, 0)), null);
  assert.equal(endedAs(/** @type {any} */ ({}), work(0, 0)), null, 'no worktree: its changes aren\'t known');
});

test('a step’s time shows only under the pointer or with the keys on it, so its words have the room', async () => {
  const groups = (await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/sidebargroups.css', import.meta.url), 'utf8')).replace(/\r/g, '');
  assert.match(groups, /\n\.closed-step time \{ display: none;/);
  assert.match(groups, /\n\.closed-step:is\(:hover, :focus-visible\) > time \{ display: block; \}/);
});
