// Tests for a To do task dropped on an agent's terminal (src/Termilly.Desktop/wwwroot/js/todoterminal.js): what the agent is
// sent, what the task becomes, and when it's refused.
// Run with: node --test tests/js/todoterminal.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { hostAnswers, sentToHost, wired, rightClick, row } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, emit, EVENTS } = await import(`${js}store.js`);
const { findTask, setStatus } = await import(`${js}todo.js`);
const { teams } = await import(`${js}teamstate.js`);
const { sendTaskBack } = await import(`${js}todoactions.js`);
const { implementIn } = await import(`${js}todoterminal.js`);
const { initTodo } = await import(`${js}todopanel.js`);
const { wireTaskDrop } = await import(`${js}terminals.js`);
const { TASK_DRAG } = await import(`${js}dom.js`);

const REF = { kind: 'workspace', id: 'A' };
const ENTER = '\r';
/** What happens while the folder's uncommitted work is kept. */
let meanwhile = () => {};
hostAnswers({ 'gitview:status': () => ({ data: null }), 'gitview:snapshot': () => (meanwhile(), { data: null }) });
/** Lets the waits before Enter pass too. */
const settle = async () => { for (let i = 0; i < 30; i++) { await new Promise(r => setImmediate(r)); mock.timers.tick(300); } };

const setup = ({ task = {}, agent = {}, profile = 'cl' } = {}) => {
  meanwhile = () => {};
  sentToHost.length = 0;
  const profiles = [{ id: 'cl', name: 'Claude Code', icon: 'claude', startCommand: 'claude' }, { id: 'srv', name: 'web1', icon: 'ssh', source: 'ssh' }];
  const tab = { id: 't1', wsId: 'A', profile, tags: [], cwd: '/a', agent: agent && { source: 'hooks', kind: 'claude', state: 'done', folder: '/a/sub', ...agent } };
  Object.assign(state, {
    profiles, defaultProfile: 'cl', activeId: 'A', tabs: new Map([['t1', tab]]),
    workspaces: [{ id: 'A', name: 'A', color: 0, cwd: '/a', tasks: [{ id: 'k1', text: 'Fix the login', details: 'On Safari', created: 1, ...task }] }],
  });
  state.todo = { list: REF, lists: {}, open: false, implementWith: 'prompt' };
  Object.assign(teams, { loaded: true, runs: [], list: [] });
  return tab;
};
const typed = () => sentToHost.filter(m => m.type === 'input').map(m => m.data);
/** The dialogs open. */
const windows = () => globalThis.document.body.children.filter(el => el.className === 'modal-layer');
/** Shows words the user typed, and hasn't sent, in the agent's input line. */
const showTyped = tab => {
  const rows = ['─'.repeat(40), '> fix the', '─'.repeat(40)];
  const line = text => ({ translateToString: () => text, length: text.length, isWrapped: false, getCell: x => (x < text.length ? { getChars: () => text[x], getWidth: () => 1, isDim: () => 0, isInverse: () => 0 } : undefined) });
  tab.view = { term: { rows: 3, cols: 40, focus: () => {}, buffer: { active: { baseY: 0, cursorX: 9, cursorY: 1, length: 3, getLine: y => (rows[y] === undefined ? undefined : line(rows[y])) } }, onWriteParsed: () => ({ dispose: () => {} }) } };
};
/** A server's agent takes the prompt, and ends its turn. */
const turnOn = (tab, message = '') => {
  for (const change of [{ state: 'working' }, { state: 'done', message }]) {
    tab.agent = { ...tab.agent, ...change };
    emit(EVENTS.agent, tab);
  }
};
/** Runs `then` right after the prompt is pasted, before its Enter. */
const oncePasted = async then => {
  while (!typed().length) await new Promise(r => setImmediate(r));
  then();
  await settle();
};
const now = () => findTask('k1').task;
/** Whether the task was taken as far as keeping the folder's work, which is just before it's typed. */
const kept = () => sentToHost.some(m => m.type === 'gitview:snapshot');

test('a dropped task is sent to the agent there, and is In progress in its terminal', async () => {
  const tab = setup();
  emit(EVENTS.taskDrop, { tab, id: 'k1' });
  await settle();
  const [prompt, enter] = typed();
  assert.match(prompt, /'Fix the login'.* Details: On Safari.*This is task k1\..*finish_task/);
  assert.equal(enter, ENTER);
  const { status, terminal, plan, workedIn } = now();
  assert.deepEqual([status, terminal, plan.by, plan.reviewers, workedIn], ['progress', 't1', 'claude', [], { folder: '/a/sub', terminal: 't1' }]);
  assert.equal(kept(), true);
});

test('unless To do is set to a prompt, a dropped task opens Implement’s window and nothing is typed', async () => {
  const tab = setup();
  delete state.todo.implementWith;
  emit(EVENTS.taskDrop, { tab, id: 'k1' });
  await settle();
  assert.deepEqual([windows().length, typed(), now().status], [1, [], undefined]);
  windows().forEach(layer => layer.remove());
});

test('no window opens on a dropped task that can’t be implemented', async () => {
  const tab = setup({ task: { status: 'review' } });
  delete state.todo.implementWith;
  emit(EVENTS.taskDrop, { tab, id: 'k1' });
  await settle();
  assert.deepEqual([windows().length, typed()], [0, []]);
});

test('an agent that works on something takes the task too, after its turn', async () => {
  const tab = setup({ agent: { state: 'working' } });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.equal(typed().length, 2);
});

test('nothing is typed, and the task stays as it is, when the agent waits for an answer', async () => {
  const tab = setup({ agent: { state: 'needs-input' } });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([typed(), now().status], [[], undefined]);
});

test('a task already in progress, in Review, done or held by a team run is refused', async () => {
  for (const task of [{ status: 'progress', terminal: 't1' }, { status: 'review' }, { done: true }]) {
    const tab = setup({ task });
    const before = structuredClone(now());
    await Promise.all([implementIn(tab, 'k1'), settle()]);
    assert.deepEqual([typed(), now()], [[], before]);
  }
  const tab = setup();
  teams.runs = [{ id: 'r', name: 'Run', state: 'working', todo: { task: 'k1' } }];
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([typed(), now().status], [[], undefined]);
});

test('set back to Open before it was typed, the task is not sent', async () => {
  const tab = setup();
  meanwhile = () => setStatus(REF, 'k1', 'open');
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([kept(), typed(), now().status], [true, [], undefined]);
});

test('an agent that ended before it was typed leaves the shell alone, and the task Open', async () => {
  const tab = setup();
  meanwhile = () => { tab.agent = null; };
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([kept(), typed(), now().status], [true, [], undefined]);
});

test('on an SSH host the task goes to Review with the reply the turn ends with', async () => {
  const tab = setup({ profile: 'srv' });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.doesNotMatch(typed()[0], /finish_task/);
  turnOn(tab, 'Fixed it');
  assert.deepEqual([now().status, now().review.summary], ['review', 'Fixed it']);
});

test('an SSH host’s agent in the middle of a turn is not given a task: that turn’s end would finish it', async () => {
  const tab = setup({ profile: 'srv', agent: { state: 'working' } });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([typed(), now().status], [[], undefined]);
});

test('a second task for an SSH host’s agent waits until the first is done', async () => {
  const tab = setup({ profile: 'srv' });
  state.workspaces[0].tasks.push({ id: 'k2', text: 'Another', created: 2 });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  await Promise.all([implementIn(tab, 'k2'), settle()]);
  assert.deepEqual([typed().length, findTask('k2').task.status], [2, undefined]);
});

test('an agent reached by ssh typed in a local shell is a server’s: it replies, and Send back goes to it', async () => {
  const tab = Object.assign(setup(), { remoteCwd: '/srv/app' });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.doesNotMatch(typed()[0], /finish_task/);
  assert.deepEqual(now().workedIn, { folder: '/srv/app', terminal: 't1', server: true });
  turnOn(tab);
  assert.equal(now().status, 'review');
  sentToHost.length = 0;
  assert.equal(sendTaskBack(REF, now(), { words: 'Still broken', files: [] }), '');
  await settle();
  assert.match(typed()[0], /Still broken/);
  assert.doesNotMatch(typed()[0], /finish_task/);
});

test('with a server’s terminal closed, Send back never runs here instead', async () => {
  const tab = Object.assign(setup(), { remoteCwd: '/srv/app' });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  turnOn(tab);
  state.tabs.delete('t1');
  assert.match(sendTaskBack(REF, now(), { words: 'Still broken', files: [] }), /isn’t running/);
  assert.equal(sentToHost.some(m => m.type === 'schedule:run'), false);
});

test('another agent started in the terminal meanwhile does not get the task', async () => {
  const tab = setup({ agent: { session: 's1' } });
  meanwhile = () => { tab.agent = { ...tab.agent, session: 's2' }; };
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([kept(), typed(), now().status], [true, [], undefined]);
});

test('set back to Open while the agent asks something, the task is not sent once that is answered', async () => {
  const tab = setup();
  meanwhile = () => { tab.agent.state = 'needs-input'; };
  await Promise.all([implementIn(tab, 'k1').catch(() => {}), (async () => {
    await settle();
    setStatus(REF, 'k1', 'open');
    tab.agent.state = 'working';
    emit(EVENTS.agent, tab);
    await settle();
  })()]);
  assert.deepEqual([kept(), typed(), now().status], [true, [], undefined]);
});

test('text the user has not sent yet is left alone', async () => {
  const tab = setup();
  showTyped(tab);
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([kept(), typed(), now().status], [false, [], undefined]);
});

test('text typed while the folder is kept is left alone too, and the task is Open again', async () => {
  const tab = setup();
  meanwhile = () => showTyped(tab);
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  assert.deepEqual([kept(), typed(), now().status], [true, [], undefined]);
});

test('set back to Open between the paste and its Enter, the task is not submitted', async () => {
  const tab = setup();
  await Promise.all([implementIn(tab, 'k1'), oncePasted(() => setStatus(REF, 'k1', 'open'))]);
  assert.deepEqual([typed().includes(ENTER), now().status], [false, undefined]);
});

test('another agent started between the paste and its Enter is not sent the task', async () => {
  const tab = setup({ agent: { session: 's1' } });
  await Promise.all([implementIn(tab, 'k1'), oncePasted(() => { tab.agent = { ...tab.agent, session: 's2' }; })]);
  assert.deepEqual([typed().includes(ENTER), now().status], [false, undefined]);
});

test('a server’s late word that its turn before ended does not finish the task', async () => {
  const tab = setup({ profile: 'srv' });
  await Promise.all([implementIn(tab, 'k1'), settle()]);
  emit(EVENTS.agent, tab);
  assert.equal(now().status, 'progress');
  turnOn(tab, 'Fixed it');
  assert.deepEqual([now().status, now().review.summary], ['review', 'Fixed it']);
});

test('a task dragged from the list carries its id, and still its text', () => {
  setup();
  initTodo();
  const data = {};
  const dataTransfer = { setData: (type, value) => { data[type] = value; } };
  wired('todopanel.js', '.td-list', 'dragstart').dispatch('dragstart', { ...rightClick({ '.td-task': { ...row({ task: 'k1' }), querySelector: () => ({ textContent: 'Fix the login' }) } }), dataTransfer });
  assert.deepEqual([data, dataTransfer.effectAllowed], [{ [TASK_DRAG]: 'k1', 'text/plain': 'Fix the login' }, 'move']);
});

/** What a terminal does with a drag let go on it: whether it takes it, and the task it hands on. */
function dropOn(tab, types) {
  const body = globalThis.document.createElement('div');
  const handed = [];
  const off = on(EVENTS.taskDrop, m => handed.push(m.id));
  let taken = 0;
  wireTaskDrop(tab, body);
  const e = { dataTransfer: { types, getData: type => (type === TASK_DRAG ? 'k1' : '') }, preventDefault: () => { taken += 1; } };
  body.dispatch('dragover', e);
  body.dispatch('drop', e);
  off?.();
  return { taken, handed };
}

test('only a terminal whose agent can have the task takes it', async () => {
  const refused = { taken: 0, handed: [] };
  assert.deepEqual(dropOn(setup(), [TASK_DRAG, 'text/plain']), { taken: 2, handed: ['k1'] });
  assert.deepEqual(dropOn(setup(), ['text/plain']), refused, 'other text');
  assert.deepEqual(dropOn(setup({ agent: null }), [TASK_DRAG]), refused, 'a shell');
  assert.deepEqual(dropOn(Object.assign(setup(), { team: { run: 'r' } }), [TASK_DRAG]), refused, 'a team run’s member');
  assert.deepEqual(dropOn(Object.assign(setup(), { virtual: { kind: 'pc' } }), [TASK_DRAG]), refused, 'another computer’s');
  await settle();
});
