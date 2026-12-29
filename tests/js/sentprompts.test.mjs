// @ts-check
// Tests for sending a chat's prompt to a new agent (js/nextprompt.js, js/sentprompts.js, js/sentlines.js), with the host's
// answers about git made up: the menu, what opens, what the keyboard and both chats show, a merge, and closing it.
// Run with: node --test tests/js/sentprompts.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { hostAnswers, sentToHost, menuShape, menuLabels, clickMenuRow, closeMenus, copied } from './domstub.mjs';

// xterm and its add-ons as stand-ins that take any call: a new terminal opens one.
/** @returns {any} */
const anything = () => new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : anything()), apply: () => anything(), construct: () => anything(), set: () => true });
for (const name of ['Terminal', 'FitAddon', 'ImageAddon', 'SearchAddon', 'SerializeAddon', 'Unicode11Addon', 'UnicodeGraphemesAddon', 'WebLinksAddon', 'WebglAddon', 'ClipboardAddon']) /** @type {any} */ (globalThis)[name] ??= anything();

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { nextOffered, goesAway, picksAway, takesAlong, openNextMenu, backHere, wentAway, couldntGo, placeholderAway, showNext } = await import(`${js}nextprompt.js`);
const { sendToNewAgent, mergesToTell, toldMerges, isStartingOn } = await import(`${js}sentprompts.js`);
const { startsInWorktree } = await import(`${js}worksin.js`);
const { withSentPrompts, wireSentPrompts } = await import(`${js}sentlines.js`);
const { KNOWS } = await import(`${js}nextpromptrules.js`);
const { taskNameReport } = await import(`${js}taskname.js`);
const { nameWorktree } = await import(`${js}worktreeopen.js`);
const { HOOK_EVENT } = await import(`${js}constants.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);

const SESSION = '11112222-aaaa-bbbb-cccc-333344445555';
const settled = () => new Promise(resolve => setImmediate(() => setImmediate(resolve)));
const button = globalThis.document.createElement('button');

Object.assign(globalThis.window, { setInterval, clearInterval });

/** @type {any} */ let ws;
/** @type {any} */ let lead;
/** What git answers to a new worktree. @type {(m: any) => any} */
let makes = () => ({});
const created = () => sentToHost.filter(m => m.type === 'worktree:create');
/** @type {any} */
const NO_ASKS = { menuOf: () => null, pick() {} };

const view = () => ({
  el: globalThis.document.createElement('div'), body: globalThis.document.createElement('div'), header: globalThis.document.createElement('div'),
  term: { focus() {}, scrollToBottom() {}, onWriteParsed: () => ({ dispose() {} }), buffer: { active: { viewportY: 0, baseY: 0, cursorY: 0 } } },
});

beforeEach(() => {
  closeMenus();
  sentToHost.length = 0;
  copied.length = 0;
  state.tabs.clear();
  lead = { id: 'lead', wsId: 'w1', name: 'Discounts', tags: [], profile: 'claude', startCwd: '/app', cwd: '/app', view: view(), interactive: 'claude', agent: { state: 'done', kind: 'claude', session: SESSION, at: 1, hadTurn: true } };
  state.tabs.set('lead', lead);
  ws = { id: 'w1', name: 'one', color: '#58a6ff', cwd: '/app', focusId: 'lead', root: { kind: 'leaf', tabId: 'lead' } };
  state.workspaces = [ws];
  state.activeId = 'w1';
  state.profiles = [{ id: 'claude', name: 'Claude Code', startCommand: 'claude', icon: 'claude' }];
  state.settings.agents.afterSending = 'stay';
  state.settings.agents.copyUncommitted = true;
  state.settings.agents.worktreeLimit = 6;
  receiveFromHost({ type: 'git:status', states: [{ folder: '/app', state: { root: '/app', branch: 'main', changed: 3 } }] });
  makes = m => ({ ok: true, repo: '/app', path: `/app.worktrees/${m.branch}`, branch: m.branch, copied: 0 });
  hostAnswers({ 'worktree:create': m => ({ type: 'answer', ...makes(m) }) });
});

/** Sends as the box does. */
const sendAway = async (prompt = 'Add gift cards', type = async () => true) => { const r = await sendToNewAgent(lead, prompt, takesAlong(lead), type); await settled(); return r; };
const child = () => [...state.tabs.values()].find((/** @type {any} */ t) => t.id !== 'lead');
const htmlOf = (/** @type {any} */ tab, /** @type {any[]} */ lines = [], asks = NO_ASKS) => withSentPrompts(tab, lines, lines.map(l => ({ key: l.key, html: l.key })), asks, {});

test('Ctrl+Enter sends one prompt to a new agent, and what is picked for the next stays', () => {
  assert.equal(goesAway(lead, true, true), true);
  assert.equal(goesAway(lead, false, true), false, 'the first prompt places the agent itself');
  assert.equal(goesAway({ ...lead, worker: { parent: 'x' } }, true, true), false, 'only where the choice is offered');
  for (const after of ['stay', 'keep']) {
    state.settings.agents.afterSending = after;
    wentAway(lead);
    assert.equal(picksAway(lead), false, after);
  }
  couldntGo(lead, null);
  assert.equal(picksAway(lead), false, 'taken back by the user');
  couldntGo(lead, 'No room.');
  assert.equal(picksAway(lead), true, 'sent again it goes there too, not to the agent here');
});

test('Ctrl+Enter starts a first prompt in a new worktree, though This folder is picked', () => {
  assert.equal(startsInWorktree(lead, false), false);
  assert.equal(startsInWorktree(lead, false, true), true);
  assert.equal(startsInWorktree(lead, true, true), false, 'a later prompt goes to a new agent instead');
  assert.equal(startsInWorktree({ ...lead, worktree: { branch: 'agent/x' } }, false, true), false, 'it has one');
});

test('the menu says where the next prompt goes, what the new agent knows and what happens after', () => {
  assert.equal(nextOffered(lead, true), true);
  assert.equal(nextOffered(lead, false), false, 'the first prompt places the agent itself, as before');
  openNextMenu(lead, button, () => {});
  assert.deepEqual(menuShape(), ['*This folder', 'New worktree', '-', '*This conversation', 'Only the prompt', '-', '*Copy 3 uncommitted files', 'After sending']);
  clickMenuRow('New worktree');
  assert.equal(goesAway(lead, true), true);
  assert.deepEqual(takesAlong(lead), { knows: KNOWS.conversation, copyFiles: true });
  assert.equal(backHere(lead), true, 'Esc');
  assert.equal(goesAway(lead, true), false);
  assert.equal(backHere(lead), false, 'a second Esc is the agent’s');
});

test('Only the prompt turns New worktree on, and After sending is remembered', () => {
  openNextMenu(lead, button, () => {});
  clickMenuRow('Only the prompt');
  assert.deepEqual([goesAway(lead, true), takesAlong(lead).knows], [true, KNOWS.prompt]);
  openNextMenu(lead, button, () => {});
  clickMenuRow('After sending');
  assert.deepEqual(menuLabels(), ['Stay here', 'Stay here, keep New worktree on', 'Go to the new agent']);
  clickMenuRow('Stay here, keep New worktree on');
  assert.equal(state.settings.agents.afterSending, 'keep');
  wentAway(lead);
  assert.equal(goesAway(lead, true), true);
  state.settings.agents.afterSending = 'stay';
  wentAway(lead);
  assert.equal(goesAway(lead, true), false);
});

test('a prompt opens a new agent that knows the conversation, from the branch here, and the keyboard stays', async () => {
  assert.deepEqual(await sendAway(), { sent: true, problem: null });
  const [asked] = created();
  assert.deepEqual([asked.folder, asked.branch, asked.base, asked.changesFrom], ['/app', 'agent/add-gift-cards', 'main', '/app']);
  const next = child();
  assert.equal(next.startCwd, '/app.worktrees/agent/add-gift-cards');
  assert.equal(next.start.command, `claude --resume ${SESSION} --fork-session`);
  assert.equal(next.worktree.base, 'main');
  assert.equal(next.openedBy, undefined, 'the agent here gets no say over it');
  assert.deepEqual([next.startedFrom.parent, next.startedFrom.branch, next.startedFrom.knows], ['lead', 'main', KNOWS.conversation]);
  assert.equal(ws.focusId, 'lead');
  assert.equal(lead.sentPrompts.length, 1);
  assert.equal(isStartingOn(lead.sentPrompts[0]), true);
});

test('with only the prompt it starts as its profile does, and Go to the new agent leaves it in front', async () => {
  state.settings.agents.afterSending = 'go';
  await sendToNewAgent(lead, 'Add gift cards', { knows: KNOWS.prompt, copyFiles: false }, async () => true);
  assert.equal(created()[0].changesFrom, null);
  assert.equal(child().start.command, 'claude');
  assert.equal(ws.focusId, child().id);
});

test('a chat in a worktree of its own starts the next one from its branch, beside the repository', async () => {
  lead.worktree = { repo: '/repo', path: '/app', branch: 'agent/one' };
  receiveFromHost({ type: 'git:status', states: [{ folder: '/app', state: { root: '/app', branch: 'agent/one', changed: 0, worktree: true } }] });
  await sendAway();
  assert.deepEqual([created()[0].folder, created()[0].base, created()[0].changesFrom], ['/repo', 'agent/one', null]);
  assert.equal(child().worktree.base, 'agent/one');
});

test('when the worktree can’t be made nothing opens, and git’s words are kept for the box', async () => {
  makes = () => ({ ok: false, message: 'no space left' });
  assert.deepEqual(await sendAway(), { sent: false, problem: 'The worktree couldn’t be made: no space left' });
  assert.equal(state.tabs.size, 1);
  assert.equal(lead.sentPrompts, undefined);
  couldntGo(lead, 'x');
  state.settings.agents.worktreeLimit = 2;
  for (const id of ['a', 'b']) state.tabs.set(id, { id, wsId: 'w1', tags: [], worktree: { path: `/${id}` } });
  assert.match((await sendAway()).problem, /2 worktrees are in use/);
});

test('the prompt is typed once the agent is ready, and its chat begins there', async () => {
  /** @type {string[]} */
  const typed = [];
  await sendAway('Add gift cards', /** @type {any} */ (async (/** @type {any} */ t, /** @type {string} */ text) => { typed.push(`${t.id}:${text}`); return true; }));
  const next = child();
  Object.assign(next, { interactive: 'claude', start: null, agent: { state: 'idle', kind: 'claude', session: 'child-session-1', at: 2 } });
  mock.timers.tick(5_000);
  await settled();
  assert.deepEqual(typed, [`${next.id}:Add gift cards`]);
  assert.equal(isStartingOn(lead.sentPrompts[0]), false);
});

test('an agent that never starts leaves the prompt on the clipboard, and its line says so', async () => {
  await sendAway();
  child().exited = true;
  mock.timers.tick(5_000);
  await settled();
  assert.deepEqual(copied, ['Add gift cards']);
  assert.match(htmlOf(lead)[0].html, /Prompt not sent/);
});

test('the prompt’s line stands where it was sent, asks for the new agent, and leads to it', async () => {
  await sendAway('Add <gift> cards');
  const next = child();
  const { at } = lead.sentPrompts[0];
  const lines = [{ key: 'before', at: at - 5 }, { key: 'after', at: at + 5 }];
  assert.deepEqual(htmlOf(lead, lines).map((/** @type {any} */ p) => p.key), ['before', `sent:${at}`, 'after']);
  next.interactive = 'claude';
  next.agent = { state: 'needs-input', kind: 'claude', session: 'child-session-1', at: 2 };
  /** @type {any[]} */
  const picked = [];
  const asks = { menuOf: () => ({ title: 'Run npm test?', context: [], choices: [{ key: '1', label: 'Yes', detail: '', picked: true }, { key: '2', label: 'No', detail: '', picked: false }] }), pick: (/** @type {any[]} */ ...a) => picked.push(a) };
  const { html } = htmlOf(lead, [], asks)[0];
  assert.match(html, /Add &lt;gift&gt; cards/);
  assert.match(html, /Needs you/);
  assert.match(html, /Run npm test\?.*data-sent-choice="1"/s);

  const el = globalThis.document.createElement('div');
  wireSentPrompts(lead, el, /** @type {any} */ (asks));
  const within = (/** @type {Record<string, any>} */ has) => ({ closest: (/** @type {string} */ sel) => has[sel] ?? null });
  const attr = (/** @type {string} */ value, dataset = {}) => ({ getAttribute: () => value, dataset });
  /** @type {any} */ (el).dispatch('click', { target: within({ '[data-sent]': attr(next.id), '[data-sent-choice]': attr('1'), '[data-menu]': attr('', { menu: 'm' }) }) });
  assert.deepEqual(picked.map(([t, key, menu]) => [t.id, key, menu]), [[next.id, '1', 'm']]);
  /** @type {any} */ (el).dispatch('click', { target: within({ '[data-sent]': attr(next.id), '[data-sent-open]': attr('') }) });
  assert.equal(ws.focusId, next.id);
  assert.match(htmlOf(next)[0].html, /Started from <button[^>]*>Discounts<\/button> on main/);
});

test('a question the new agent asks first is waited out, and a prompt it then didn’t take is copied', async () => {
  let typed = 0;
  await sendAway('Add gift cards', /** @type {any} */ (async () => { typed++; return false; }));
  const next = child();
  Object.assign(next, { interactive: 'claude', start: null, agent: { state: 'needs-input', kind: 'claude', session: 'child-session-1', at: 2 } });
  for (let i = 0; i < 3; i++) { mock.timers.tick(5_000); await settled(); }
  assert.equal(typed, 0);
  Object.assign(next, { start: null });
  next.agent.state = 'idle';
  for (let i = 0; i < 3; i++) { mock.timers.tick(5_000); await settled(); }
  assert.equal(typed, 1);
  assert.ok(copied.includes('Add gift cards'));
});

test('the conversation given is the one it was sent from, whatever the agent here goes on to meanwhile', async () => {
  makes = m => { lead.agent.session = 'another-session-9'; return { ok: true, repo: '/app', path: '/x', branch: m.branch, copied: 0 }; };
  await sendAway();
  assert.equal(child().start.command, `claude --resume ${SESSION} --fork-session`);
});

test('a merge that is undone is no longer told', async () => {
  await sendAway();
  const next = child();
  next.worktree.merged = { commit: 'c1', base: 'main', commits: 2 };
  emit(EVENTS.tab, next);
  assert.equal(mergesToTell(lead).length, 1);
  next.worktree.merged = null;
  emit(EVENTS.tab, next);
  assert.equal(mergesToTell(lead).length, 0);
});

test('New worktree stays picked while its repository isn’t seen, so the box can show it isn’t offered', () => {
  openNextMenu(lead, button, () => {});
  clickMenuRow('New worktree');
  receiveFromHost({ type: 'git:status', states: [{ folder: '/app', state: null }] });
  assert.deepEqual([picksAway(lead), goesAway(lead, true)], [true, false]);
});

test('merged and closed: its line stays, the agent here is told once, and Open brings the conversation back', async () => {
  await sendAway();
  const next = child();
  Object.assign(next, { interactive: 'claude', agent: { state: 'done', kind: 'claude', session: 'child-session-1', at: 2, hadTurn: true } });
  next.worktree.merged = { commit: 'c1', base: 'main', commits: 2 };
  emit(EVENTS.tab, next);
  state.tabs.delete(next.id);
  emit(EVENTS.tabClosed, next);
  assert.match(htmlOf(lead)[0].html, /Merged into main/);
  const merges = mergesToTell(lead);
  assert.deepEqual(merges.map((/** @type {any} */ m) => [m.branch, m.base, m.commits]), [['agent/add-gift-cards', 'main', 2]]);
  assert.equal(mergesToTell(lead).length, 1, 'still to tell until a prompt went');
  toldMerges([{ ...merges[0], commit: 'c0' }]);
  assert.equal(mergesToTell(lead).length, 1, 'another merge than the prompt told of');
  toldMerges(merges);
  assert.deepEqual(mergesToTell(lead), []);
  assert.equal(lead.sentPrompts[0].session, 'child-session-1');

  const back = { id: 'back', wsId: 'w1', name: 'Gift cards', tags: [], view: view(), interactive: 'claude', agent: { state: 'idle', kind: 'claude', session: 'child-session-1', at: 3 } };
  state.tabs.set('back', back);
  emit(EVENTS.agent, back);
  assert.equal(lead.sentPrompts[0].id, 'back');
  assert.equal(/** @type {any} */ (back).startedFrom.parent, 'lead');
});

test('a prompt with pictures the new agent didn’t get is copied with their files', async () => {
  await sendToNewAgent(lead, 'Like [Image #1]', { ...takesAlong(lead), copied: 'Like "C:\\a.png"' }, async () => false);
  child().exited = true;
  mock.timers.tick(5_000);
  await settled();
  // Earlier tests’ agents may give up on the same tick.
  assert.ok(copied.includes('Like "C:\\a.png"'));
  assert.ok(!copied.includes('Like [Image #1]'));
});

test('whether the uncommitted files go along is remembered, for other terminals too', () => {
  const other = { ...lead, id: 'other' };
  state.tabs.set('other', other);
  openNextMenu(lead, button, () => {});
  clickMenuRow('Copy 3 uncommitted files');
  assert.equal(state.settings.agents.copyUncommitted, false);
  assert.equal(takesAlong(other).copyFiles, false, 'another terminal leaves them too');
  openNextMenu(other, button, () => {});
  clickMenuRow('Copy 3 uncommitted files');
  assert.deepEqual([state.settings.agents.copyUncommitted, takesAlong(lead).copyFiles], [true, true]);
});

test('the button counts the files that go along, and the menu leaves them out', () => {
  const el = globalThis.document.createElement('div');
  const where = /** @type {any} */ (globalThis.document.createElement('button'));
  const shown = () => { showNext(lead, el, where, true); return where.title; };
  assert.equal(shown(), 'Next prompt goes to: This folder');
  openNextMenu(lead, button, () => {});
  clickMenuRow('Only the prompt');
  assert.equal(shown(), 'Next prompt goes to: New worktree, with 3 uncommitted files');
  assert.equal(placeholderAway(lead), 'Message a new agent');
  openNextMenu(lead, button, () => {});
  clickMenuRow('Copy 3 uncommitted files');
  assert.equal(shown(), 'Next prompt goes to: New worktree');
  assert.deepEqual(takesAlong(lead), { knows: KNOWS.prompt, copyFiles: false });
  receiveFromHost({ type: 'git:status', states: [{ folder: '/app', state: { root: '/app', branch: 'main', changed: 0 } }] });
  openNextMenu(lead, button, () => {});
  assert.ok(!menuShape().some((/** @type {string} */ row) => row.includes('uncommitted')), 'nothing to copy');
});

// ---- The branch is called as the terminal ----

/** The new agent reports its first prompt, as main.js passes it on. @param {any} next */
function firstPrompt(next, prompt = 'instead of having worktree icon on the right, put it as a overlay icon') {
  state.settings.agents.nameByTask = true;
  Object.assign(next, { interactive: 'claude', agent: { source: 'hooks', state: 'working', kind: 'claude', session: 'child-session-1', at: 2 } });
  const report = { event: HOOK_EVENT.userPromptSubmit, prompt };
  taskNameReport(next, report);
  return nameWorktree(next, report);
}
/** Its agent gives the task a name. @param {any} next @param {string} name */
const nameIt = (next, name) => receiveFromHost({ type: HOST.tasknameNamed, id: next.id, session: 'child-session-1', name, request: sentToHost.filter(m => m.type === PAGE.tasknameAsk).at(-1)?.request });
const renames = () => sentToHost.filter(m => m.type === PAGE.worktreeRename).map(m => [m.branch, m.to]);
/** Git takes every new name but these. @param {string[]} taken */
const gitRenames = (...taken) => hostAnswers({
  'worktree:create': m => ({ type: 'answer', ...makes(m) }),
  'worktree:rename': m => ({ type: 'answer', ...(taken.includes(m.to) ? { ok: false, message: 'a branch already exists' } : { ok: true, name: m.to, message: '' }) }),
});

test('a sent prompt’s branch takes the name its agent gives the task, as its line shows both', async () => {
  gitRenames();
  await sendAway('instead of having worktree icon on the right, put it as a overlay icon');
  const next = child();
  assert.equal(next.worktree.branch, 'agent/instead-of-having-worktree-icon');
  const { path } = next.worktree;
  const named = firstPrompt(next);
  nameIt(next, 'Worktree icon overlay placement');
  await named;
  assert.equal(next.worktree.branch, 'agent/worktree-icon-overlay-placement');
  assert.equal(next.worktree.path, path, 'its folder stays: the agent is in it');
  assert.deepEqual([lead.sentPrompts[0].name, lead.sentPrompts[0].branch], ['Worktree icon overlay placement', 'agent/worktree-icon-overlay-placement']);
  await firstPrompt(next, 'and the tooltip');
  assert.equal(renames().length, 1, 'later prompts leave the branch');
});

test('a name that is taken gets a number, and what was made from the branch follows it', async () => {
  gitRenames('agent/icon-overlay');
  await sendAway('put the icon as an overlay');
  const next = child();
  const before = next.worktree.branch;
  const made = { id: 'made', wsId: 'w1', tags: [], worktree: { repo: '/app', path: '/made', branch: 'agent/other', base: before }, startedFrom: { parent: next.id, name: '', branch: before, at: 1, knows: KNOWS.prompt } };
  state.tabs.set('made', /** @type {any} */ (made));
  const named = firstPrompt(next);
  nameIt(next, 'Icon overlay');
  await named;
  assert.equal(next.worktree.branch, 'agent/icon-overlay-2');
  assert.deepEqual([made.worktree.base, made.startedFrom.branch], ['agent/icon-overlay-2', 'agent/icon-overlay-2']);
});

test('a sent prompt’s branch keeps the prompt’s words when its agent gives no name', async () => {
  gitRenames();
  await sendAway('put the icon as an overlay');
  const next = child();
  const named = firstPrompt(next);
  mock.timers.tick(200_000);
  await named;
  assert.deepEqual([next.worktree.branch, renames()], ['agent/put-the-icon-as-an', []]);
});

test('a branch made before its prompt gets the prompt’s words when the name is slow, then the name', async () => {
  gitRenames();
  await sendAway('put the icon as an overlay');
  const next = child();
  next.worktree = { repo: '/app', path: '/t1', branch: 'agent/task-1', unnamed: true };
  const named = firstPrompt(next, 'put the icon as an overlay');
  mock.timers.tick(31_000);
  await settled();
  assert.equal(next.worktree.branch, 'agent/put-the-icon-as-an');
  nameIt(next, 'Icon overlay');
  await named;
  assert.equal(next.worktree.branch, 'agent/icon-overlay');
});

test('a branch stays as it is once its terminal is closed or its work merged', async () => {
  gitRenames();
  await sendAway('put the icon as an overlay');
  const next = child();
  const merged = firstPrompt(next);
  next.worktree.merged = { commit: 'c1', base: 'main', commits: 1 };
  nameIt(next, 'Icon overlay');
  await merged;
  Object.assign(next.worktree, { merged: null, unnamed: true });
  const closed = firstPrompt(next);
  state.tabs.delete(next.id);
  emit(EVENTS.tabClosed, next);
  await closed;
  assert.deepEqual(renames(), []);
});

test('a worktree made from a branch that is named meanwhile starts from its new name', async () => {
  lead.worktree = { repo: '/repo', path: '/app', branch: 'agent/one' };
  receiveFromHost({ type: 'git:status', states: [{ folder: '/app', state: { root: '/app', branch: 'agent/one', changed: 0, worktree: true } }] });
  state.settings.agents.setupCommands = { '/app': 'npm ci' };
  const { setupCommand } = await import(`${js}worktreesetup.js`);
  const { worktreeBeside } = await import(`${js}sentprompts.js`);
  hostAnswers({
    'worktree:create': m => ({ type: 'answer', ...makes(m) }),
    'worktree:setup': () => { lead.worktree.branch = 'agent/gift-cards'; return { type: 'answer', ok: true, exitCode: 0, message: '' }; },
  });
  assert.equal(setupCommand('/app'), 'npm ci');
  const { place } = await worktreeBeside(lead, 'Add gift cards', false);
  assert.equal(place?.base, 'agent/gift-cards');
});
