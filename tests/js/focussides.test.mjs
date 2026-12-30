// @ts-check
// Tests for what stands beside a chat in Focus (js/focussiderules.js, js/focussideitems.js, js/focussidesmore.js,
// js/focussidesmenu.js): where each item is, how it moves and hides, and what each one says of the app's state.
// Run with: node --test tests/js/focussides.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, restore, saveNow } = await import(`${js}store.js`);
const { PAGE } = await import(`${js}protocol.js`);
const { SETTING_VALUES, AGENT_KIND, AGENT_STATE, COMPACT_KIND, COMPACT_VERB } = await import(`${js}constants.js`);
const { startOf, sidesFrom, sideOf, formOf, withHidden, withPlaced, withForm, withStep, SIDE_ITEMS, SIDE_NAME } = await import(`${js}focussiderules.js`);
const { chatSides, setChatSides, resetChatSides, sidesChanged } = await import(`${js}focussidelayout.js`);
const { itemHtml, sideHtml } = await import(`${js}focussideitems.js`);
const { sideItemEntries, addEntries } = await import(`${js}focussidesmenu.js`);
const { attachmentsIn } = await import(`${js}focusattachments.js`);
const { clickMore } = await import(`${js}focussidesmore.js`);
const { landsBefore } = await import(`${js}focussidesdrag.js`);
const { turnChanges, changedFiles } = await import(`${js}compactchanges.js`);

const { focusChatSides: START } = SETTING_VALUES;
const always = () => true;
const line = (/** @type {string} */ kind, /** @type {string} */ text, more = {}) => ({ key: text, kind, text, ...more });
const edit = (/** @type {string} */ path, /** @type {string} */ detail, more = {}) => line(COMPACT_KIND.tool, path, { verb: COMPACT_VERB.edit, detail, done: true, ...more });

/** @type {any} */ let tab;
/** @type {any} */ let ws;
const chat = (more = {}) => ({ tab, ws, family: [], prompts: [], at: -1, parts: [], turn: () => [], ...more });
const says = (/** @type {string} */ id, more = {}, sides = chatSides()) => itemHtml(id, sides, chat(more));
/** The names on the rows. @param {string} html */
const names = html => [...html.matchAll(/class="beside-name">([^<]*)</g)].map(m => m[1]);
const row = (/** @type {Record<string, string>} */ attrs) => ({ hasAttribute: (/** @type {string} */ a) => a in attrs, getAttribute: (/** @type {string} */ a) => attrs[a] ?? null, dataset: {} });

beforeEach(() => {
  state.tabs.clear();
  tab = { id: 't', wsId: 'w', name: 'Checkout', title: '', tags: [], interactive: 'claude', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.idle, line: '' }, compact: { lines: [] } };
  state.tabs.set('t', tab);
  ws = { id: 'w', name: 'shop', cwd: 'D:\\shop', focusId: 't', root: { kind: 'leaf', tabId: 't' } };
  state.workspaces = [ws];
  state.activeId = 'w';
  state.chatSides = {};
  state.notepad = { open: false, pages: [], activeId: null };
  state.schedules = { ...state.schedules, list: [] };
  state.settings.interface = { ...state.settings.interface, focusChatSides: START.contents, showActivity: true };
  state.settings.changes = { ...state.settings.changes, enabled: true };
});

test('My prompts lists the chat’s prompts, newest first, and shows the one being read however far back it is', () => {
  const prompts = Array.from({ length: 9 }, (_, i) => ({ line: line(COMPACT_KIND.prompt, `Ask <${i}>`, { at: 1000 }), at: i * 2 }));
  assert.equal(says('prompts'), '', 'nothing asked yet');
  const html = says('prompts', { prompts, at: 8 });
  assert.deepEqual(names(html), ['Ask &lt;8&gt;', 'Ask &lt;7&gt;', 'Ask &lt;6&gt;', 'Ask &lt;5&gt;', 'Ask &lt;4&gt;', 'Ask &lt;3&gt;', 'Show all 9']);
  assert.match(html, /^<button class="beside-row reading" data-beside-prompt="16" title="Ask &lt;8&gt;">/, 'a click goes to its place in the chat');
  assert.equal(names(itemHtml('prompts', chatSides(), chat({ prompts, at: 8 }), new Set(['prompts']))).length, 10);
  assert.match(says('prompts', { prompts, at: 1 }), /beside-row reading" data-beside-prompt="2"/);
});

test('My prompts is off until added, and stands beside Activity, whose time line keeps its prompts', () => {
  assert.ok(Object.values(START).every((/** @type {any} */ choice) => sideOf(startOf(choice), 'prompts') === null));
  const add = addEntries('right', always).find((/** @type {any} */ e) => e.label === 'My prompts');
  assert.equal(add?.checked, false);
  add?.action?.();
  assert.equal(sideOf(chatSides(), 'prompts'), 'right');
  const prompts = [{ line: line(COMPACT_KIND.prompt, 'Fix it', { at: 1000 }), at: 0 }];
  assert.deepEqual([names(says('prompts', { prompts })), names(says('timeline', { prompts }))], [['Fix it'], ['Fix it']]);
});

test('a prompt an earlier agent of the chat got is shortened by that one, and none of a terminal that keeps no history', async () => {
  state.settings.agents = { ...state.settings.agents, nameByTask: true };
  const asked = () => sentToHost.filter(m => m.type === PAGE.promptlinesAsk).map(m => [m.agent, ...m.prompts]);
  const prompt = (/** @type {string} */ key, /** @type {string} */ text) => ({ line: line(COMPACT_KIND.prompt, text, { key }), at: 0 });
  tab.noHistory = true;
  says('timeline', { prompts: [prompt('a', 'a private prompt that must stay in here')] });
  tab.noHistory = false;
  tab.handed = { talks: [{ agent: AGENT_KIND.codex, session: 's0' }], session: null };
  says('timeline', { prompts: [prompt('earlier:s0:p1', 'the prompt that the first agent was given')] });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(asked(), [[AGENT_KIND.codex, 'the prompt that the first agent was given']]);
});

test('each choice in Settings starts with the items it had', () => {
  assert.deepEqual([startOf(START.none).left, startOf(START.none).right], [[], []]);
  assert.deepEqual([startOf(START.contents).left, startOf(START.contents).right], [['activity'], ['plan', 'branch', 'changes']]);
  assert.deepEqual([startOf(START.edges).right, formOf(startOf(START.edges), 'timeline'), formOf(startOf(START.edges), 'terminals')], [['changes'], 'marks', 'going']);
  assert.equal(startOf('sideways'), startOf(START.default));
});

test('saved sides keep each known item once, and only looks it has', () => {
  assert.deepEqual(sidesFrom({ left: ['todo', 'gone', 'todo'], right: ['todo', 'plan', 7], forms: { timeline: 'marks', plan: 'marks', changes: 'x' }, page: 'p' }, START.contents),
    { left: ['todo'], right: ['plan'], forms: { timeline: 'marks' }, page: 'p' });
  assert.deepEqual(sidesFrom({ left: 'x', forms: null }, START.contents), { left: [], right: [], forms: {} });
  for (const nothing of [undefined, null, 'x']) assert.equal(sidesFrom(nothing, START.edges), startOf(START.edges));
});

test('an item moves up and down, to the other side, and off', () => {
  const sides = startOf(START.contents);
  assert.deepEqual(withPlaced(sides, 'branch', 'right', 'plan').right, ['branch', 'plan', 'changes']);
  assert.equal(withPlaced(sides, 'plan', 'right', 'branch'), sides, 'dropped where it is, nothing changes');
  const over = withPlaced(sides, 'branch', 'left', 'activity');
  assert.deepEqual([over.left, over.right], [['branch', 'activity'], ['plan', 'changes']]);
  assert.deepEqual(withPlaced(sides, 'todo', 'left').left, ['activity', 'todo']);
  assert.equal(sideOf(withHidden(sides, 'plan'), 'plan'), null);
});

test('up and down pass over items with nothing to say now', () => {
  const sides = { left: ['activity'], right: ['plan', 'sent', 'branch', 'changes'], forms: {} }, shows = (/** @type {string} */ id) => id !== 'sent';
  assert.deepEqual(withStep(sides, 'branch', true, shows)?.right, ['branch', 'plan', 'sent', 'changes']);
  assert.deepEqual(withStep(sides, 'plan', false, shows)?.right, ['sent', 'branch', 'plan', 'changes']);
  assert.deepEqual(withStep(sides, 'branch', false, shows)?.right, ['plan', 'sent', 'changes', 'branch']);
  assert.deepEqual([withStep(sides, 'plan', true, shows), withStep(sides, 'changes', false, shows), withStep(sides, 'todo', true, shows)], [null, null, null]);
});

test('what the user arranges is kept for each choice, and Reset goes back to what it starts with', () => {
  setChatSides(withPlaced(chatSides(), 'todo', 'left'));
  assert.equal(sidesChanged(), true);
  state.settings.interface.focusChatSides = START.edges;
  assert.deepEqual([chatSides(), sidesChanged()], [startOf(START.edges), false]);
  state.settings.interface.focusChatSides = START.contents;
  assert.deepEqual(chatSides().left, ['activity', 'todo']);
  resetChatSides();
  assert.deepEqual([chatSides(), sidesChanged()], [startOf(START.contents), false]);
});

test('the arrangement comes back after a restart', () => {
  restore({ version: 1, workspaces: [], chatSides: { contents: { left: ['todo'], right: [], forms: {} } } });
  assert.deepEqual(chatSides(), { left: ['todo'], right: [], forms: {} });
});

test('an item\'s menu: how it shows, where it can go, and Hide', () => {
  const entries = (/** @type {string} */ id) => sideItemEntries(id, always).map((/** @type {any} */ e) => (e.label ? `${e.label}${e.picked ? '*' : ''}${e.disabled ? '-' : ''}` : '|'));
  assert.deepEqual(entries('changes'), ['Total*', 'By prompt', '|', 'Move up', 'Move down-', 'Move to the left', '|', 'Hide']);
  assert.deepEqual(entries('activity'), ['Terminals', 'Time line', '|', 'Move up-', 'Move down-', 'Move to the right', '|', 'Hide']);
  const pick = (/** @type {string} */ id, /** @type {string} */ label) => sideItemEntries(id, always).find((/** @type {any} */ e) => e.label === label).action();
  pick('changes', 'By prompt');
  assert.equal(formOf(chatSides(), 'changes'), 'prompt');
  pick('changes', 'Move to the left');
  assert.deepEqual(chatSides().left, ['activity', 'changes']);
  pick('changes', 'Hide');
  assert.equal(sideOf(chatSides(), 'changes'), null);
});

test('Add lists every item, with where it is or that it has nothing now', () => {
  const entries = () => addEntries('left', (/** @type {string} */ id) => id !== 'plan');
  assert.deepEqual(entries().slice(0, SIDE_ITEMS.length).map((/** @type {any} */ e) => e.label), SIDE_ITEMS.map((/** @type {string} */ id) => SIDE_NAME[id]));
  const of = (/** @type {string} */ label) => entries().find((/** @type {any} */ e) => e.label === label);
  assert.deepEqual([of('Activity').hint, of('Branch').hint, of('Plan').hint, of('To do').hint], ['Left', 'Right', 'Nothing now', '']);
  assert.equal(of('Reset').disabled, true);
  of('To do').action();
  assert.deepEqual([chatSides().left, of('To do').checked, of('Reset').disabled], [['activity', 'todo'], true, false]);
  of('To do').action();
  assert.equal(sideOf(chatSides(), 'todo'), null);
});

test('a side has its items in order under their names, leaves out the empty ones, and ends with Add', () => {
  tab.changes = [{ path: 'a', added: 1, removed: 0 }];
  tab.compact.lines = [line(COMPACT_KIND.tool, 'to do list', { verb: COMPACT_VERB.plan, plan: [{ text: 'One', done: true }, { text: 'Two', done: false }] })];
  const html = sideHtml('right', chatSides(), chat(), new Set());
  assert.deepEqual([...html.matchAll(/data-beside-item="(\w+)"/g)].map(m => m[1]), ['plan', 'changes']);
  assert.match(html, /draggable="true">Plan 1 of 2</);
  assert.match(html, /data-beside-add="right">.*<span>Add<\/span><\/button>$/);
});

test('changes by prompt are the files its steps changed, each once', () => {
  const turn = [edit('src/total.ts', '+9 -2'), edit('src/total.ts', '+1'), edit('src/bad.ts', '+5', { failed: true }), edit('docs/<a>.md', '-3')];
  assert.deepEqual(changedFiles(turn), [{ path: 'src/total.ts', added: 10, removed: 2 }, { path: 'docs/<a>.md', added: 0, removed: 3 }]);
  assert.deepEqual(turnChanges(turn), { files: 2, added: 10, removed: 5 });
  assert.deepEqual(names(says('changes', { turn: () => turn }, withForm(chatSides(), 'changes', 'prompt'))), ['total.ts', '&lt;a&gt;.md']);
});

test('pictures sent are listed with the prompt they went with, the newest of many', () => {
  const prompts = [line(COMPACT_KIND.prompt, 'Look at [Image #1] and [Image #2]', { pictures: 2 }), line(COMPACT_KIND.prompt, 'No picture')].map((l, at) => ({ line: l, at }));
  const html = says('sent', { prompts });
  assert.deepEqual([names(html), /data-beside-prompt="0"/.test(html)], [['Image #1', 'Image #2'], true]);
  const many = Array.from({ length: 9 }, (_, i) => ({ line: line(COMPACT_KIND.prompt, `[Image #${i + 1}]`, { pictures: 1 }), at: i }));
  assert.deepEqual(names(says('sent', { prompts: many })), ['Image #4', 'Image #5', 'Image #6', 'Image #7', 'Image #8', 'Image #9', 'Show all 9']);
  assert.deepEqual(names(itemHtml('sent', chatSides(), chat({ prompts: many }), new Set(['sent-images']))).slice(-2), ['Image #9', 'Show fewer']);
});

test('attachments are in groups, each only with something in it', () => {
  const heads = (/** @type {string} */ html) => [...html.matchAll(/class="beside-sub">([^<]*)</g)].map(m => m[1]);
  assert.equal(SIDE_NAME.sent, 'Attachments');
  assert.equal(says('sent', { prompts: [{ line: line(COMPACT_KIND.prompt, 'Nothing with it'), at: 0 }] }), '');
  assert.deepEqual(heads(says('sent', { prompts: [{ line: line(COMPACT_KIND.prompt, 'Look', { pictures: 1 }), at: 0 }] })), ['Images']);
  assert.equal(says('sent', { prompts: [{ line: line(COMPACT_KIND.prompt, 'What is [Image #1] in a chat?'), at: 0 }] }), '', 'words alone are no picture');
});

test('a picture sent without its number in the words is listed, opens, and its time leads to the prompt', () => {
  const html = says('sent', { prompts: [{ line: line(COMPACT_KIND.prompt, 'Look "here"', { key: 'k1', pictures: 2, at: 1000 }), at: 3 }] });
  assert.deepEqual(names(html), ['Image #1', 'Image #2']);
  assert.match(html, /data-beside-picture data-line="k1" data-shot="1" title="Image #2"/);
  assert.match(html, /data-beside-prompt="3" title="Go to the prompt">\d/);
});

test('a file named in several prompts is listed once, at the last of them; image files go with the images', () => {
  const paths = [['D:\\shop\\src\\total.ts'], ['D:\\my shots\\cart.PNG', '/home/a/notes.md'], ['D:\\shop\\src\\total.ts']];
  const prompts = paths.map((_, at) => ({ line: line(COMPACT_KIND.prompt, String(at)), at }));
  const { images, files } = attachmentsIn(prompts, (/** @type {any} */ l) => paths[Number(l.text)].map(path => ({ path })));
  assert.deepEqual(images.map((/** @type {any} */ f) => [f.name, f.title, f.at]), [['cart.PNG', 'D:\\my shots\\cart.PNG', 1]]);
  assert.deepEqual(files.map((/** @type {any} */ f) => [f.name, f.at]), [['notes.md', 1], ['total.ts', 2]]);
});

test('each group of attachments opens on its own', () => {
  const prompts = Array.from({ length: 9 }, (_, i) => ({ line: line(COMPACT_KIND.prompt, `[Image #${i + 1}]`, { pictures: 1 }), at: i }));
  assert.match(says('sent', { prompts }), /data-beside-all="sent-images"/);
});

test('usage has the context once it\'s known, and nothing before', () => {
  assert.equal(says('usage'), '');
  tab.claude = { context: { used: 62.4, size: 200000 } };
  assert.match(says('usage'), /<span>Context<\/span><small>62%<\/small>/);
  assert.doesNotMatch(says('usage'), /5 hours|Week/);
});

test('waiting for you lists this workspace too, then the others', () => {
  assert.equal(says('waiting'), '');
  tab.agent.state = AGENT_STATE.needsInput;
  const own = names(says('waiting'));
  assert.equal(own.length, 1);
  state.tabs.set('o', { ...tab, id: 'o', wsId: 'x', name: 'Router', agent: { ...tab.agent } });
  state.workspaces.push(/** @type {any} */ ({ id: 'x', name: 'net', cwd: null, focusId: 'o', root: { kind: 'leaf', tabId: 'o' } }));
  assert.deepEqual(names(says('waiting')), [...own, 'Router']);
});

test('open tasks of the chat and its workspace are listed; the box closes one, not one an agent works on', () => {
  tab.tasks = [{ id: '1', text: 'Mine' }];
  ws.tasks = [{ id: '2', text: 'Email <b>' }, { id: '3', text: 'Old', done: true }, { id: '4', text: 'Taken', status: 'progress' }];
  const html = says('todo');
  assert.deepEqual(names(html), ['Mine', 'Email &lt;b&gt;', 'Taken']);
  assert.equal(html.split(' disabled').length - 1, 1);
  assert.equal(clickMore(tab, row({ 'data-beside-tick': '2' })), true);
  assert.equal(ws.tasks.find((/** @type {any} */ t) => t.id === '2').done, true);
  assert.deepEqual(names(says('todo')), ['Mine', 'Taken']);
  assert.equal(clickMore(tab, row({ 'data-beside-open': 'git' })), false);
});

test('the Notepad has the start of the page picked, else of the one it is at', () => {
  assert.equal(says('notepad'), '');
  state.notepad = /** @type {any} */ ({ open: false, activeId: 'a', pages: [{ id: 'a', name: 'Notes', text: '\n\n1\n2 <b>\n\n3\n4\n5\n6\n7' }, { id: 'b', name: 'Other', text: 'Else' }] });
  assert.match(says('notepad'), />1\n2 &lt;b&gt;\n3\n4\n5\n6<\/button>$/);
  assert.match(says('notepad', {}, { ...chatSides(), page: 'b' }), /title="Other">Else</);
  assert.match(says('notepad', {}, { ...chatSides(), page: 'deleted' }), /title="Notes"/);
  state.notepad.pages[1].text = ' \n';
  assert.match(says('notepad', {}, { ...chatSides(), page: 'b' }), />Empty page</, 'its menu stays in reach');
});

test('schedules are those that run in this workspace', () => {
  const s = (/** @type {string} */ name, /** @type {object} */ more) => ({ id: name, name, on: true, nextAt: Date.now() + 60000, where: 'hidden', cwd: '', wsId: null, ...more });
  state.schedules.list = /** @type {any} */ ([s('In it', { cwd: 'D:\\shop\\api' }), s('Next door', { cwd: 'D:\\shopping' }), s('Opens here', { where: 'new', wsId: 'w' }), s('Off', { on: false, cwd: 'D:\\shop' }), s('Server', { where: 'server', cwd: 'D:\\shop' })]);
  state.schedules.list.push(.../** @type {any} */ ([s('In Checkout', { where: 'terminal', terminal: 'checkout', cwd: 'D:\\net' }), s('No workspace of its own', { where: 'new' }), s('Elsewhere', { where: 'new', wsId: 'x' }), s('Its terminal is closed', { where: 'terminal', terminal: 'gone', wsId: 'w' }), s('Skipped while closed', { where: 'terminal', terminal: 'gone', wsId: 'w', closed: 'skip' })]));
  state.workspaces.push(/** @type {any} */ ({ id: 'x', name: 'net', cwd: null, focusId: null, root: null }));
  assert.deepEqual(names(says('schedules')).sort(), ['In Checkout', 'In it', 'Its terminal is closed', 'No workspace of its own', 'Opens here']);
});

test('a dragged item lands before the one whose upper half the mouse is on, else last', () => {
  const at = (/** @type {number} */ top) => ({ getBoundingClientRect: () => ({ top, height: 40 }) });
  const items = [at(0), at(60)];
  assert.deepEqual([10, 30, 90].map(y => items.indexOf(landsBefore(items, y))), [0, 1, -1]);
});

test('the terminals’ heading counts the rows under it, for Agentic', () => {
  const at = (/** @type {string} */ state) => ({ ...tab, id: state, name: state, agent: { ...tab.agent, state } });
  const family = [tab, at(AGENT_STATE.working), at(AGENT_STATE.idle)];
  const headed = (/** @type {string} */ form) => sideHtml('right', withForm(withPlaced(chatSides(), 'activity', 'right'), 'terminals', form), chat({ family }), new Set());
  assert.match(headed('all'), /<span class="beside-count"> 2<\/span>/);
  assert.match(headed('going'), /<span class="beside-count"> 1<\/span>/);
});

test('in Focus each terminal keeps its own arrangement, across a restart too, and Agentic has the one for all', () => {
  const other = { ...tab, id: 'o' }, FOCUS = 'focus';
  state.tabs.set('o', other);
  ws.view = FOCUS;
  ws.root = { kind: 'split', dir: 'row', ratio: 0.5, a: { kind: 'leaf', tabId: 't' }, b: { kind: 'leaf', tabId: 'o' } };
  const add = (/** @type {any} */ of) => addEntries('left', always, of).find((/** @type {any} */ e) => e.label === 'To do').action();
  add(tab);
  assert.deepEqual([chatSides(tab).left, chatSides(other), chatSides()], [['todo'], startOf(START.none), startOf(START.contents)]);
  assert.deepEqual([sidesChanged(tab), sidesChanged(other)], [true, false]);
  saveNow();
  const saved = sentToHost.findLast(m => m.type === PAGE.stateSave).state;
  state.tabs.clear();
  restore(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual([chatSides(state.tabs.get('t')).left, chatSides(state.tabs.get('o')).left], [['todo'], []]);
  state.workspaces[0].view = 'agentic';
  assert.deepEqual(chatSides(state.tabs.get('t')), startOf(START.contents));
  state.workspaces[0].view = FOCUS;
  resetChatSides(state.tabs.get('t'));
  assert.deepEqual(chatSides(state.tabs.get('t')), startOf(START.none));
});

test('an item’s menu says Auto compact in Agentic, as the workspaces’ bar does, and nothing of it in Focus', () => {
  const labels = (/** @type {any} */ makeSmall) => sideItemEntries('plan', () => true, undefined, makeSmall).map((/** @type {any} */ e) => e.label);
  assert.ok(labels(() => {}).includes('Auto compact'));
  assert.ok(!labels(undefined).includes('Auto compact'));
});
