// Tests for Implement with To do set to a prompt (src/Termilly.Desktop/wwwroot/js/implementstart.js): it starts at once with
// the list's plan, and its window opens only when that plan needs something picked.
// Run with: node --test tests/js/implementstart.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostAnswers, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { findTask } = await import(`${js}todo.js`);
const { teams } = await import(`${js}teamstate.js`);
const { waitOf } = await import(`${js}implementjobs.js`);
const { openImplementTasks } = await import(`${js}implementwindow.js`);

const REF = { kind: 'workspace', id: 'A' };
const FOLDER = 'D:/a';
hostAnswers({ 'gitview:status': () => ({ data: null }), 'gitview:snapshot': () => ({ data: null }) });
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };
const windows = () => globalThis.document.body.children.filter(el => el.className === 'modal-layer');
const setup = ({ implementWith, members = [{ id: 'm1', name: 'Builder', role: 'builder', agent: 'claude' }] } = {}) => {
  windows().forEach(layer => layer.remove());
  sentToHost.length = 0;
  Object.assign(state, {
    profiles: [{ id: 'cl', name: 'Claude Code', icon: 'claude', startCommand: 'claude' }], defaultProfile: 'cl', activeId: 'A', tabs: new Map([['x', { id: 'x' }]]),
    workspaces: [{ id: 'A', name: 'A', color: 0, cwd: FOLDER, tasks: ['a', 'b'].map(id => ({ id, text: `Task ${id}`, created: 1 })) }],
  });
  const plan = { by: { agent: 'claude', member: 'm1' }, run: 'silent', allow: 'all', tree: false, atOnce: 2 };
  state.todo = { list: REF, open: false, implementWith, plans: { 'workspace:A': { by: 'claude', reviewers: [], rounds: 1, run: 'silent', setup: plan } } };
  Object.assign(teams, { loaded: true, runs: [], list: [], members, roles: [] });
};
const tasks = (...ids) => ids.map(id => findTask(id).task);
const runs = () => sentToHost.filter(m => m.type === 'schedule:run').length;

test('with a prompt, Implement starts at once with the list’s plan and opens no window', async () => {
  setup({ implementWith: 'prompt' });
  assert.equal(await openImplementTasks(REF, tasks('a', 'b')), true);
  await settle();
  assert.deepEqual([windows().length, runs(), tasks('a')[0].status, waitOf('b')?.held], [0, 1, 'progress', false]);
});

test('unless it’s set to a prompt, the window opens and nothing starts', async () => {
  for (const implementWith of [undefined, 'window']) {
    setup({ implementWith });
    void openImplementTasks(REF, tasks('a'));
    await settle();
    assert.deepEqual([windows().length, runs()], [1, 0]);
  }
});

test('with a prompt and no builder to pick from, the window opens to say so', async () => {
  setup({ implementWith: 'prompt', members: [] });
  void openImplementTasks(REF, tasks('a'));
  await settle();
  assert.deepEqual([windows().length, runs()], [1, 0]);
  windows().forEach(layer => layer.remove());
});
