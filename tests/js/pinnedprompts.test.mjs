// @ts-check
// Tests for the prompts pinned beside a chat in Focus (js/pinnedprompts.js, js/pinnedpromptrules.js, js/sentlines.js): where
// they are, what each of the two previews says, and what stays in the chat.
// Run with: node --test tests/js/pinnedprompts.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sentToHost } from './domstub.mjs';

/** @type {any} */ (globalThis).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, saveNow } = await import(`${js}store.js`);
const { SETTING_VALUES, AGENT_KIND, AGENT_STATE, COMPACT_KIND, COMPACT_VERB } = await import(`${js}constants.js`);
const { PAGE } = await import(`${js}protocol.js`);
const { pinnedAt, pinOrder, stepOrder } = await import(`${js}pinnedpromptrules.js`);
const { pinsHtml, pinAt, unpin, pinEntries, pinFromChat, stepsOf, liveBeside } = await import(`${js}pinnedprompts.js`);
const { itemHtml } = await import(`${js}focussideitems.js`);
const { noteSent, hasStarted } = await import(`${js}sentprompts.js`);
const { withSentPrompts, wireSentPrompts } = await import(`${js}sentlines.js`);
const { default: LAYOUT } = await import(`${js}settings/appearancelayout.js`);
const { LAYOUT_TAB } = await import(`${js}themepickerlayout.js`);

const { pinnedPrompts: LOOK } = SETTING_VALUES;
/** @type {any} */ let chat;
/** @type {any} */ let child;
/** @type {any} */ let menu;
const asks = { menuOf: () => menu, pick() {} };
const sentOf = (/** @type {string} */ id, at = 1) => ({ id, prompt: `Prompt <${id}>`, at, agent: AGENT_KIND.claude, name: `Name ${id}`, branch: `agent/${id}` });
const ids = (/** @type {any[]} */ list) => list.map(s => s.id);
const html = (/** @type {string} */ side = 'right', open = new Set()) => pinsHtml(chat, side, open, asks);
const inChat = () => withSentPrompts(chat, [], [], asks, {}).map((/** @type {any} */ p) => p.html).join('');
/** Folds one's card out, or back, as its chevron does. */
const fold = (/** @type {any} */ sent) => {
  const el = globalThis.document.createElement('div');
  wireSentPrompts(chat, el, asks);
  /** @type {any} */ (el).dispatch('click', { target: { closest: (/** @type {string} */ sel) => (sel === '[data-sent-fold]' ? { getAttribute: () => String(sent.at) } : null) } });
};
const tool = (/** @type {string} */ verb, /** @type {string} */ text, more = {}) => ({ key: text, kind: COMPACT_KIND.tool, verb, text, done: true, ...more });

beforeEach(() => {
  state.tabs.clear();
  menu = null;
  child = { id: 'a', wsId: 'w', name: 'Name a', tags: [], interactive: 'claude', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.working, hadTurn: true }, startedFrom: { parent: 'chat', at: 5 }, compact: { lines: [] } };
  chat = { id: 'chat', wsId: 'w', name: 'Chat', tags: [], sentPrompts: [sentOf('a', 1), sentOf('b', 2), sentOf('c', 3)] };
  for (const tab of [chat, child]) state.tabs.set(tab.id, tab);
  state.workspaces = [{ id: 'w', name: 'shop', focusId: 'chat', root: { kind: 'leaf', tabId: 'chat' } }];
  state.settings.interface = { ...state.settings.interface, pinnedPrompts: LOOK.card };
});

test('pins stand in the order they were put, on the side they were put', () => {
  const [a, b, c] = chat.sentPrompts;
  pinAt(chat, a, 'right');
  pinAt(chat, b, 'right');
  pinAt(chat, c, 'right', a);
  assert.deepEqual(ids(pinnedAt(chat.sentPrompts, 'right')), ['c', 'a', 'b']);
  pinAt(chat, b, 'left');
  assert.deepEqual([ids(pinnedAt(chat.sentPrompts, 'left')), ids(pinnedAt(chat.sentPrompts, 'right'))], [['b'], ['c', 'a']]);
  assert.deepEqual(ids(pinOrder(chat.sentPrompts, a, 'right', a)), ['c', 'a'], 'dropped on itself, it stays');
  assert.deepEqual([ids(stepOrder(chat.sentPrompts, a, true) ?? []), stepOrder(chat.sentPrompts, a, false)], [['a', 'c'], null]);
  unpin(chat, a);
  assert.deepEqual(ids(pinnedAt(chat.sentPrompts, 'right')), ['c']);
  assert.deepEqual(ids(chat.sentPrompts), ['a', 'b', 'c'], 'the chat keeps them where they were sent');
});

test('the chat’s pin puts it on the side used last, and takes it off', () => {
  const [a, b] = chat.sentPrompts;
  pinAt(chat, a, 'left');
  pinFromChat(chat, b);
  assert.equal(b.pinned.side, 'left');
  pinFromChat(chat, b);
  assert.equal(b.pinned, undefined);
});

test('a pinned prompt leaves a line in the chat, and its card for where there is no room beside it', () => {
  assert.ok(!inChat().includes('data-pin-toggle'));
  fold(chat.sentPrompts[0]);
  assert.ok(inChat().includes('data-pin-toggle') && !inChat().includes('cv-sent-line'));
  pinAt(chat, chat.sentPrompts[0], 'left');
  const drawn = inChat();
  assert.match(drawn, /cv-sent-line[^>]*data-pin-find="1"[^]*Name a[^]*Pinned on the left/);
  assert.match(drawn, /class="cv-sent working pinned"/);
  const css = readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/pinnedprompts.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.focus-view.with-lists .cv-sent.pinned { display: none; }'));
  assert.ok(css.includes('.cv-sent-line, .cv-sent-pin { display: none; }'), 'nowhere else is anything different');
});

test('in the chat one is a line, the agent’s icon and its name as a link, that folds out to its card and back', () => {
  chat.sentPrompts = [sentOf('a', 1)];
  const line = inChat();
  assert.match(line, /class="cv-sent folded working beside"[^>]*><[^]*<button class="link-btn cv-sent-name" data-sent-open[^>]*>Name a<\/button><button class="cv-sent-fold"[^>]*aria-expanded="false"/);
  assert.ok(!line.includes('Prompt &lt;a&gt;'));
  fold(chat.sentPrompts[0]);
  assert.match(inChat(), /Prompt &lt;a&gt;[^]*agent\/a[^]*aria-expanded="true"/);
  fold(chat.sentPrompts[0]);
  assert.equal(inChat(), line);
});

test('one that needs the user shows its card, with no way to fold it', () => {
  chat.sentPrompts = [sentOf('a', 1)];
  child.agent.state = AGENT_STATE.needsInput;
  assert.match(inChat(), /class="cv-sent needs"[^]*Prompt &lt;a&gt;/);
  assert.ok(!inChat().includes('data-sent-fold'));
});

test('a line keeps its state in words where the terminals beside the chat don’t have it', () => {
  chat.sentPrompts = [sentOf('a', 1), sentOf('gone', 2)];
  assert.match(inChat(), /class="cv-sent folded closed"/);
  const says = (/** @type {string} */ cls) => assert.match(inChat(), new RegExp(`class="cv-sent folded ${cls}"`));
  child.wsId = 'other';
  says('working');
  Object.assign(child, { wsId: 'w', detached: { x: 0 } });
  says('working');
  delete child.detached;
  says('working beside');
  state.settings.interface.showActivity = false;
  says('working');
  state.settings.interface.showActivity = true;
  child.agent.state = AGENT_STATE.done;
  says('done beside');
  chat.sentPrompts[0].merged = { commit: 'c', base: 'main', commits: 1 };
  says('merged');
});

test('an agent on its way to its first prompt spins among the terminals', () => {
  Object.assign(child, { interactive: null, agent: null });
  const spins = () => itemHtml('terminals', { left: ['activity'], right: [], forms: {} }, { tab: chat, ws: state.workspaces[0], family: [chat, child], prompts: [], at: -1, parts: [], turn: () => [], redraw() {} }).includes('activity spin');
  assert.equal(spins(), false);
  noteSent(chat, child, { prompt: 'Go', agent: AGENT_KIND.claude });
  assert.equal(spins(), true);
  hasStarted(chat, child);
  assert.equal(spins(), false);
});

test('the small card has the prompt, the name and the state', () => {
  pinAt(chat, chat.sentPrompts[0], 'right');
  const drawn = html();
  assert.ok(drawn.includes('Prompt &lt;a&gt;') && drawn.includes('Name a') && drawn.includes('data-since="5"'));
  assert.equal(html('left'), '');
  assert.ok(!drawn.includes('pin-steps'));
  assert.match(html('right', new Set(['pin:1'])), /pin-prompt all/);
});

test('live has the last three steps since the prompt, the newest marked', () => {
  state.settings.interface.pinnedPrompts = LOOK.live;
  pinAt(chat, chat.sentPrompts[0], 'right');
  child.compact.lines = [tool(COMPACT_VERB.read, 'old.js'), { key: 'p', kind: COMPACT_KIND.prompt, text: 'x' }, tool(COMPACT_VERB.read, 'src/a.js'), tool(COMPACT_VERB.search, 'width'),
    tool(COMPACT_VERB.edit, 'D:\\shop\\src\\b.js', { detail: '+4 -1' }), tool(COMPACT_VERB.run, 'npm <test>', { done: false })];
  assert.deepEqual(stepsOf(child).map((/** @type {any} */ s) => s.text), ['Search width', 'Edit b.js', 'Run npm <test>']);
  assert.deepEqual([liveBeside(child), liveBeside(chat), liveBeside(undefined)], [chat, null, null]);
  const drawn = html();
  assert.ok(drawn.includes('class="now"') && drawn.includes('Run npm &lt;test&gt;') && !drawn.includes('Prompt &lt;a&gt;'));
});

test('live without the agent’s chat says what it does now, and once done what it said and changed', () => {
  state.settings.interface.pinnedPrompts = LOOK.live;
  pinAt(chat, chat.sentPrompts[0], 'right');
  child.compact = undefined;
  child.agent.line = 'Editing b.js';
  assert.ok(html().includes('Editing b.js'));
  child.agent = { ...child.agent, state: AGENT_STATE.done, reply: 'The box is **wide** now. More follows.' };
  child.compact = { lines: [{ key: 'p', kind: COMPACT_KIND.prompt, text: 'x' }, tool(COMPACT_VERB.edit, 'b.js', { detail: '+4 -1' })] };
  const drawn = html();
  assert.ok(drawn.includes('The box is wide now.') && !drawn.includes('More follows') && drawn.includes('+4') && !drawn.includes('class="now"'));
});

test('both show its question with the buttons that answer it', () => {
  pinAt(chat, chat.sentPrompts[0], 'right');
  child.agent.state = AGENT_STATE.needsInput;
  menu = { title: 'Fold <all>?', choices: [{ key: '1', label: 'Yes' }, { key: '2', label: 'No' }] };
  for (const look of LOOK.all) {
    state.settings.interface.pinnedPrompts = look;
    const drawn = html();
    assert.ok(drawn.includes('Fold &lt;all&gt;?') && drawn.includes('data-sent-choice="1"') && drawn.includes('data-menu='), look);
  }
});

test('one whose terminal is closed still says how it ended', () => {
  pinAt(chat, chat.sentPrompts[1], 'right');
  chat.sentPrompts[1].merged = { commit: 'c', base: 'main', commits: 1 };
  for (const look of LOOK.all) {
    state.settings.interface.pinnedPrompts = look;
    assert.ok(html().includes('Merged') && !html().includes('data-sent-open'), look);
  }
});

test('its menu picks the preview for all pins, moves it and unpins it', () => {
  const [a, b] = chat.sentPrompts;
  pinAt(chat, a, 'right');
  pinAt(chat, b, 'right');
  const entries = () => pinEntries(chat, a, { open() {}, show() {} });
  const of = (/** @type {string} */ label) => entries().find((/** @type {any} */ e) => e.label === label);
  assert.deepEqual([of('Small card').picked, of('Live').picked, of('Move up').disabled, of('Move down').disabled], [true, false, true, false]);
  of('Live').action();
  assert.equal(state.settings.interface.pinnedPrompts, LOOK.live);
  of('Move down').action();
  assert.deepEqual(ids(pinnedAt(chat.sentPrompts, 'right')), ['b', 'a']);
  of('Move to the left').action();
  assert.equal(a.pinned.side, 'left');
  of('Unpin').action();
  assert.equal(a.pinned, undefined);
});

test('a copy of the chat has no pin: it is no prompt of a new worktree', () => {
  chat.sentPrompts = [{ ...sentOf('a'), how: 'copy' }];
  assert.ok(!inChat().includes('data-pin-toggle'));
});

test('a pinned prompt is kept however many are sent after it', () => {
  const [a] = chat.sentPrompts;
  pinAt(chat, a, 'right');
  for (let i = 0; i < 60; i++) noteSent(chat, { ...child, id: `n${i}` }, { prompt: 'x', agent: 'claude', at: 10 + i });
  assert.deepEqual([chat.sentPrompts.length, chat.sentPrompts[0], chat.sentPrompts[1].id], [50, a, 'n11']);
});

test('pins come back after a restart', () => {
  pinAt(chat, chat.sentPrompts[0], 'left');
  saveNow();
  const saved = JSON.parse(JSON.stringify(sentToHost.findLast((/** @type {any} */ m) => m.type === PAGE.stateSave).state));
  assert.deepEqual(saved.tabs.find((/** @type {any} */ t) => t.id === 'chat').sentPrompts[0].pinned, { side: 'left', place: 0 });
});

test('Settings and the Appearance picker offer both previews', () => {
  for (const page of [LAYOUT.html(), LAYOUT_TAB.html]) {
    const choice = page.split('data-setting="interface.pinnedPrompts"')[1].split('</button></span>')[0];
    assert.deepEqual([...choice.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...LOOK.all]);
  }
});
