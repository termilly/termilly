// Tests for a To do task's page and files (src/Termilly.Desktop/wwwroot/js/todopanel.js, todopage.js, todofiles.js, savedbox.js,
// tododrop.js, todoreview.js, todogithub.js): the panel is driven as a user does, with a host that answers.
// Run with: node --test tests/js/todopage.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { wired, made, rightClick, row, hostAnswers, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { initTodo } = await import(`${js}todopanel.js`);
const { findTask, setStatus, updateTask } = await import(`${js}todo.js`);
const { attach, removeFile, addTaskWith, pathsFor, readsFor } = await import(`${js}todofiles.js`);
const { SavedBox } = await import(`${js}savedbox.js`);
const { readDrop } = await import(`${js}tododrop.js`);
const { pastedFiles } = await import(`${js}todofilenames.js`);
const { issuesIn, issueCardHtml } = await import(`${js}todogithub.js`);
const { implementPrompt, silentPrompt } = await import(`${js}todolist.js`);
const { sendBackPrompt } = await import(`${js}todoplan.js`);
const { agentCommand, readsToo } = await import(`${js}agentcli.js`);
const { sendTaskBack } = await import(`${js}todoactions.js`);
const { keepTicks, withoutStep, withStep } = await import(`${js}todosteps.js`);
const { goalOfTask } = await import(`${js}teamstate.js`);

const FOLDER = 'D:\\data\\task-files';
const REF = { kind: 'workspace', id: 'A' };
/** The host keeps what it's given, unless it's told to fail. */
let refuses = '';
hostAnswers({
  'taskFiles:folder': () => ({ type: 'taskFiles:folder', folder: FOLDER }),
  'taskFiles:add': m => ({ type: 'taskFiles:added', files: refuses ? [] : m.paths.map(p => ({ name: p.split('/').pop(), size: 5 })), error: refuses || null }),
  'taskFiles:write': m => ({ type: 'taskFiles:added', files: [{ name: m.name, size: 5 }] }),
});
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); };
const setup = async tasks => {
  refuses = '';
  const profiles = [{ id: 'ps', name: 'PowerShell', icon: 'powershell' }, { id: 'cl', name: 'Claude Code', icon: 'claude', startCommand: 'claude' }];
  Object.assign(state, { profiles, defaultProfile: 'ps', workspaces: [{ id: 'A', name: 'A', color: 0, cwd: 'D:/a', tasks }], activeId: 'A', teamPage: null });
  state.todo = { list: REF, lists: {}, open: true };
  initTodo();
  await settle();
};
const task = (id, more = {}) => ({ id, text: `Task ${id}`, created: 1, ...more });
const now = id => findTask(id).task;
const part = key => made.find(e => e.origin === 'todopanel.js' && e.key === key);
const on = id => ({ ...rightClick({ '.td-task': row({ task: id }) }), detail: 1 });

test('a click only selects a task, a double click opens its page over the list', async () => {
  await setup([task('a'), task('b')]);
  wired('todopanel.js', 'aside', 'click').dispatch('click', on('a'));
  assert.equal(part('.td-page').hidden, true);
  const list = wired('todopanel.js', '.td-list', 'dblclick');
  list.dispatch('mousedown', on('a'));
  list.dispatch('dblclick', on('a'));
  assert.deepEqual([part('.td-page').hidden, part('.td-view').hidden], [false, true]);
  assert.equal(part('.td-page').dataset.task, 'a');
});

test('a done task does not open with a double click or Enter, until it is moved to Active', async () => {
  await setup([task('d', { done: true })]);
  const list = wired('todopanel.js', '.td-list', 'dblclick');
  const doubleClick = () => { list.dispatch('mousedown', on('d')); list.dispatch('dblclick', on('d')); };
  const enter = () => list.dispatch('keydown', { key: 'Enter', preventDefault() {}, target: { matches: s => s === '.td-task', dataset: { task: 'd' } } });
  doubleClick();
  enter();
  assert.equal(part('.td-page').hidden, true);
  setStatus(REF, 'd', 'open');
  doubleClick();
  assert.equal(part('.td-page').hidden, false);
});

test('a task done while its page is open can only be read there, and what was typed before is kept', async () => {
  await setup([task('a', { details: 'Words\n[ ] Step', tags: ['bug'], files: [{ name: 'a.png', size: 5 }] })]);
  const list = wired('todopanel.js', '.td-list', 'dblclick');
  list.dispatch('mousedown', on('a'));
  list.dispatch('dblclick', on('a'));
  const title = part('.td-title');
  assert.equal(title.readOnly, false);
  title.value = 'Typed before';
  title.dispatch('input', { target: title });
  setStatus(REF, 'a', 'done');
  await settle();
  assert.equal(title.readOnly, true);
  assert.equal(part('.td-desc').title, 'Move it to Active to change it');
  assert.match(part('.td-page-steps').innerHTML, /data-td="tick"[^>]*title="Move it to Active to change it" disabled/);
  assert.doesNotMatch(part('.td-page-files').innerHTML, /data-td="(attach|removeFile)"/);
  assert.doesNotMatch(part('.td-page-tags').innerHTML, /td-chip-drop/);
  const press = td => wired('todopanel.js', 'aside', 'click').dispatch('click', rightClick({ '[data-td]': { ...row({ td }), closest: s => (s === '[data-sub]' ? row({ sub: '1' }) : row({ task: 'a' })) } }));
  press('tick');
  assert.equal(now('a').details, 'Words\n[ ] Step');
  assert.equal(now('a').text, 'Typed before');
  setStatus(REF, 'a', 'open');
  await settle();
  assert.deepEqual([title.readOnly, part('.td-desc').title], [false, 'Click to change it']);
});

test('attached files are kept with the task, in its history, and go with it', async () => {
  await setup([task('a')]);
  assert.deepEqual(await attach('a', { paths: ['D:/x/log.txt'] }), { names: ['log.txt'], error: null });
  assert.deepEqual(now('a').files, [{ name: 'log.txt', size: 5 }]);
  assert.deepEqual(now('a').history.map(e => [e.what, e.name]), [['attached', 'log.txt']]);
  assert.deepEqual(pathsFor(now('a')), [`${FOLDER}\\a\\log.txt`]);
  assert.deepEqual(pathsFor(now('a'), { profile: { icon: 'wsl' } }), ['/mnt/d/data/task-files/a/log.txt']);
  assert.deepEqual([pathsFor(now('a'), { profile: {}, server: 'box' }), readsFor(now('a'), { profile: {}, server: 'box' })], [[], null], 'they stay here for a server');
});

test('a removed file leaves its name as a word', async () => {
  await setup([task('a', { details: 'See [x.png]', files: [{ name: 'x.png', size: 1 }] })]);
  removeFile('a', 'x.png');
  assert.deepEqual([now('a').files, now('a').details], [undefined, 'See x.png']);
});

test('a task made for a file that can’t be kept isn’t left behind', async () => {
  await setup([task('a')]);
  refuses = 'It’s a folder.';
  assert.equal(await addTaskWith(REF, { text: 'New' }, { paths: ['D:/x'] }), null);
  assert.deepEqual(state.workspaces[0].tasks.map(t => t.id), ['a']);
});

const box = value => {
  const heard = {};
  return { value, selectionStart: 0, selectionEnd: 0, ownerDocument: { activeElement: null }, addEventListener: (k, f) => { (heard[k] ??= []).push(f); }, fire: k => heard[k].forEach(f => f()), setSelectionRange() {} };
};

test('a box saves itself a moment after the last key, or when it’s left', () => {
  const saved = [];
  const b = box('a');
  new SavedBox(b, text => saved.push(text));
  b.value = 'ab';
  b.fire('input');
  mock.timers.tick(300);
  b.value = 'abc';
  b.fire('input');
  mock.timers.tick(300);
  assert.deepEqual(saved, []);
  mock.timers.tick(200);
  assert.deepEqual(saved, ['abc']);
  b.value = 'abcd';
  b.fire('input');
  b.fire('focusout');
  b.fire('focusout');
  assert.deepEqual(saved, ['abc', 'abcd']);
});

test('a box takes what changed elsewhere, but never over what’s typed', () => {
  const b = box('a');
  const s = new SavedBox(b, () => {});
  s.take('b');
  assert.equal(b.value, 'b');
  b.value = 'b typed';
  b.fire('input');
  s.take('c');
  assert.equal(b.value, 'b typed');
  s.flush();
  b.value = 'c and a space ';
  s.take('c and a space');
  assert.equal(b.value, 'c and a space ', 'the space being typed stays');
});

const drag = (data, files = []) => ({ types: Object.keys(data), files, getData: kind => data[kind] ?? '' });

test('a drop is read as files, a link or text, and a server’s files are refused', async () => {
  assert.deepEqual(await readDrop(drag({ 'application/x-termilly-path': 'D:\\a\\x.log\nD:\\a\\y.log' })), { files: { paths: ['D:\\a\\x.log', 'D:\\a\\y.log'] }, name: 'x.log' });
  assert.equal(await readDrop(drag({ 'application/x-termilly-path': '/x', 'application/x-termilly-server-paths': 't' })), null);
  assert.deepEqual(await readDrop(drag({ 'text/uri-list': 'file:///home/me/a%20b.txt', Files: '' }, [{ name: 'a b.txt' }])), { files: { paths: ['/home/me/a b.txt'] }, name: 'a b.txt' });
  assert.deepEqual(await readDrop(drag({ 'text/uri-list': 'https://a.b/c', 'text/plain': 'C' })), { text: 'https://a.b/c' });
  const picture = { name: 'cat.png' };
  assert.deepEqual(await readDrop(drag({ 'text/uri-list': 'https://a.b/cat.png' }, [picture])), { files: { content: [picture] }, name: 'cat.png' });
  assert.equal(await readDrop(drag({ 'text/plain': '  ' })), null);
});

test('words copied with a picture of them paste as words', () => {
  const picture = { name: 'image.png' };
  assert.deepEqual(pastedFiles([picture], 'a\tb'), []);
  assert.deepEqual(pastedFiles([picture], ''), [picture]);
  assert.deepEqual(pastedFiles([{ name: 'report.pdf' }], 'report.pdf'), [{ name: 'report.pdf' }]);
});

test('issues and pull requests named in a task, each once', () => {
  const text = 'https://github.com/a/b/issues/12#issuecomment-1 and https://github.com/a/b/issues/12, https://github.com/a/b/pull/3 https://github.com/a/b';
  assert.deepEqual(issuesIn(text).map(i => i.number), ['12', '3']);
  assert.match(issueCardHtml({ url: 'https://github.com/a/b/pull/3', number: '3' }, { title: '<T>', state: 'merged', comments: 1 }), /&lt;T&gt;.*#3 · Merged · 1 comment</);
});

test('prompts name the files, and are as they were without any', () => {
  const t = task('a');
  for (const prompt of [implementPrompt, silentPrompt]) {
    assert.equal(prompt(t, undefined, []), prompt(t));
    assert.match(prompt(t, undefined, ['D:\\x.png']), /Files that go with it, look at them first: 'D:\\x\.png'\./);
  }
  assert.equal(goalOfTask(t), 'Task a');
  assert.equal(goalOfTask(t, " Files that go with it: 'x'."), "Task a:\nFiles that go with it: 'x'.");
});

test('Claude Code may read the files’ folder; Codex reads everywhere', () => {
  assert.deepEqual([readsToo('claude', 'D:/t'), readsToo('codex', 'D:/t'), readsToo('claude', null)], [['--add-dir', 'D:/t'], [], []]);
  assert.match(agentCommand('Go', { shell: 'powershell', json: true, reads: 'D:/t' }), /Go.* --add-dir D:\/t --output-format/);
});

test('sent back, a task goes on in the agent’s own session with what the user says', async () => {
  const plan = { by: 'claude', reviewers: [], rounds: 1, run: 'silent' };
  await setup([task('a', { status: 'review', plan, files: [{ name: 'now.png', size: 1 }], review: { by: 'claude', summary: 'Did it', session: 's-1' } })]);
  sentToHost.length = 0;
  assert.equal(sendTaskBack(REF, now('a'), { words: 'Still cut off', files: ['now.png'] }), '');
  assert.equal(now('a').status, 'progress');
  assert.equal(now('a').history.at(-1).what, 'sentBack');
  const { command } = sentToHost.find(m => m.type === 'schedule:run');
  assert.match(command, /Still cut off/);
  assert.match(command, /s-1/);
  assert.match(command, /now\.png/);
  assert.doesNotMatch(command, /Did it/, 'it’s in its own session');
  assert.match(sendTaskBack(REF, now('a'), { words: 'Again', files: [] }), /isn’t in Review/);
});

test('a terminal with another session in it by now isn’t sent the task', async () => {
  const review = { by: 'claude in t', summary: 'Did it', terminal: 't', session: 's-1' };
  const plan = { by: 'claude', reviewers: [], rounds: 1, run: 'terminal' };
  await setup([task('a', { status: 'review', plan, review })]);
  state.tabs.set('t', { id: 't', wsId: 'A', profile: 'ps', interactive: 'claude', agent: { state: 'done', kind: 'claude', session: 's-2', at: 1 } });
  assert.equal(sendTaskBack(REF, now('a'), { words: 'Still wrong', files: [] }), '');
  assert.deepEqual([now('a').terminal, !!now('a').run], [undefined, true], 'its own session goes on out of sight');
  state.tabs.delete('t');
});

test('a step ticked elsewhere stays ticked under what’s typed', () => {
  const from = 'Words\n[ ] One\n[ ] Two';
  const ticked = 'Words\n[x] One\n[ ] Two';
  assert.equal(keepTicks('More words\n\n[ ] One\n[ ] Two', from, ticked), 'More words\n\n[x] One\n[ ] Two');
  assert.equal(keepTicks('[x] Two', from, from), '[x] Two');
  assert.equal(keepTicks('No steps now', from, ticked), 'No steps now');
});

test('a file that can’t be kept doesn’t take a task the user changed meanwhile', async () => {
  await setup([]);
  refuses = 'It’s a folder.';
  const adding = addTaskWith(REF, { text: 'New' }, { paths: ['D:/x'] });
  const [{ id }] = state.workspaces[0].tasks;
  updateTask(REF, id, { details: 'Mine' });
  await adding;
  assert.equal(now(id).details, 'Mine');
});

test('a new session is told what the one before it did', () => {
  assert.match(sendBackPrompt('T', { words: 'W', files: '' }, 'Did it', ''), /said: Did it What I say about it: W/);
});

test('a status changed by hand, an agent’s start and its finish are in the history', async () => {
  await setup([task('a')]);
  const plan = { by: 'codex', reviewers: [], rounds: 1, run: 'silent' };
  setStatus(REF, 'a', 'progress', { run: 'r', plan });
  setStatus(REF, 'a', 'review', { plan, review: { summary: 's', by: 'codex, silently' } });
  setStatus(REF, 'a', 'done');
  assert.deepEqual(now('a').history.map(e => [e.what, e.by]), [['started', 'Codex'], ['finished', 'codex, silently'], ['accepted', undefined]]);
});

/** Clicks Delete on the step at a line of the task on the page. @param {string} id @param {number} at */
const deleteStep = (id, at) => {
  const list = wired('todopanel.js', '.td-list', 'dblclick');
  list.dispatch('mousedown', on(id));
  list.dispatch('dblclick', on(id));
  const step = row({ sub: String(at) });
  const button = { dataset: { td: 'removeStep' }, closest: sel => ({ '[data-sub]': step, '[data-task]': row({ task: id }) })[sel] ?? null, matches: () => false };
  wired('todopanel.js', 'aside', 'click').dispatch('click', { ...rightClick({ '[data-td]': button }), detail: 1 });
};

test('a step is deleted on its own, the task and its other steps staying', async () => {
  await setup([task('a', { details: 'Why\n[ ] One\n[x] Two\n[ ] Three' }), task('b')]);
  deleteStep('a', 2);
  assert.equal(now('a').details, 'Why\n[ ] One\n[ ] Three');
  assert.ok(now('b'));
  deleteStep('a', 9); // a step that's gone meanwhile
  assert.equal(now('a').details, 'Why\n[ ] One\n[ ] Three', 'nothing else goes in its place, the task least of all');
});

test('a deleted step comes back where it was, with what changed since kept', () => {
  const before = 'Why\n[ ] One\n- [x] Two https://github.com/a/b/issues/4\n[ ] Three';
  const left = withoutStep(before, 2);
  assert.equal(left, 'Why\n[ ] One\n[ ] Three');
  assert.equal(withStep(left, before, 2), before);
  assert.equal(withStep('Why\n[x] One\n[ ] Three', before, 2), before.replace('[ ] One', '[x] One'));
  assert.equal(withStep('Why\n[ ] One\n[x] Three', before, 2), before.replace('[ ] Three', '[x] Three'), 'before the step it was before, ticked since');
  assert.equal(withStep('Why', before, 2), 'Why\n- [x] Two https://github.com/a/b/issues/4');
  assert.deepEqual([withoutStep('[ ] One', 0), withStep(undefined, '[ ] One', 0)], [undefined, '[ ] One']);
});

test('two steps deleted one after the other come back in their order, whichever is undone first', () => {
  const all = '[ ] A\n[ ] B\n[ ] C';
  const noA = withoutStep(all, 0);
  const onlyC = withoutStep(noA, 0);
  assert.equal(withStep(withStep(onlyC, all, 0), noA, 0), all);
  assert.equal(withStep(withStep(onlyC, noA, 0), all, 0), all);
});

test('a deleted step comes back in its place among steps that say the same, and at the end when it was last', () => {
  const twice = ['[ ] A', '[ ] B', '[ ] C', '[ ] B'].join('\n');
  assert.equal(withStep(withoutStep(twice, 0), twice, 0), twice);
  const two = ['[ ] A', '[ ] B'].join('\n');
  const onlyB = withoutStep(two, 0);
  assert.equal(withStep(withStep(withoutStep(onlyB, 0), two, 0), onlyB, 0), two);
});

test('a task in Review has Show terminal while the terminal the work was done in is open', async () => {
  const review = { summary: 'Did it', by: 'Claude Code' };
  const inReview = more => task('a', { status: 'review', review, ...more });
  const shown = async tasks => {
    await setup(tasks);
    return /data-td="agentTerminal" data-tab="([^"]*)"[^>]*>Show terminal</.exec(part('.td-list').innerHTML)?.[1] ?? null;
  };
  state.tabs = new Map(['t1', 't2'].map(id => [id, { id, wsId: 'A', profile: 'cl', tags: [], cwd: 'D:/a' }]));
  const workedIn = { folder: 'D:/a', terminal: 't1' };
  assert.equal(await shown([inReview({ workedIn })]), 't1');
  assert.equal(await shown([inReview({ workedIn, review: { ...review, terminal: 't2' } })]), 't2');
  assert.equal(await shown([inReview({ workedIn: { folder: 'D:/a' } })]), null, 'done out of sight');
  await shown([inReview({ workedIn })]);
  const closed = state.tabs.get('t1');
  state.tabs.delete('t1');
  emit(EVENTS.tabClosed, closed);
  await settle();
  assert.doesNotMatch(part('.td-list').innerHTML, /Show terminal/, 'its terminal closed while To do is open');
});

test('a task in progress says who has it; the words lead to the terminal, which isn\'t named again', async () => {
  state.tabs = new Map([['t1', { id: 't1', wsId: 'A', profile: 'cl', tags: [], cwd: 'D:/a', customName: 'my terminal' }]]);
  const running = { status: 'progress', plan: { by: 'claude', reviewers: ['codex'], rounds: 3 }, stage: { what: 'fixing', round: 3, count: 4 } };
  await setup([task('a', { ...running, terminal: 't1' })]);
  const html = part('.td-list').innerHTML;
  assert.match(html, /<button[^>]*data-td="agentTerminal" data-tab="t1"[^>]*>Claude Code is fixing 4 findings/);
  assert.doesNotMatch(html, /in my terminal/);
  await setup([task('a', { ...running, run: 'r1' })]);
  assert.match(part('.td-list').innerHTML, /<span>Claude Code is fixing 4 findings/, 'out of sight: nowhere to go');
});
