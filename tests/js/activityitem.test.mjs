// @ts-check
// Tests for Activity, the terminals and the time line with the chat's prompts in one item (js/focussideitems.js,
// js/focussidesmenu.js): its parts fold and are left out; and what was saved while they were three (js/activityjoin.js).
// Run with: node --test tests/js/activityitem.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, restore, emit, EVENTS } = await import(`${js}store.js`);
const { SETTING_VALUES, AGENT_KIND, AGENT_STATE, COMPACT_KIND } = await import(`${js}constants.js`);
const { sidesFrom, sideOf, startOf, withFolded, withPart, withForm, SIDE_ITEMS } = await import(`${js}focussiderules.js`);
const { chatSides, setChatSides } = await import(`${js}focussidelayout.js`);
const { agenticBar } = await import(`${js}agenticbarstate.js`);
const { smallBars, besideBars } = await import(`${js}agenticbarrules.js`);
const { smallEntries } = await import(`${js}agenticbarmenu.js`);
const { shelfHtml } = await import(`${js}agenticbarhtml.js`);
const { sideHtml, itemHtml } = await import(`${js}focussideitems.js`);
const { sideItemEntries } = await import(`${js}focussidesmenu.js`);

const { contents: CONTENTS, edges: EDGES } = SETTING_VALUES.focusChatSides;
const PARTS = ['terminals', 'timeline'];
/** @type {any} */ let tab;
/** @type {any} */ let child;
/** @type {any} */ let ws;

beforeEach(() => {
  const agent = { kind: AGENT_KIND.claude, state: AGENT_STATE.idle, line: '' };
  tab = { id: 't', wsId: 'w', name: 'Checkout', title: '', tags: [], interactive: 'claude', agent, compact: { lines: [] } };
  child = { ...tab, id: 'c', name: 'Child', openedBy: 't', agent: { ...agent } };
  state.tabs.clear();
  for (const one of [tab, child]) state.tabs.set(one.id, one);
  ws = { id: 'w', name: 'shop', cwd: null, focusId: 't', root: { kind: 'split', dir: 'row', ratio: 0.5, a: { kind: 'leaf', tabId: 't' }, b: { kind: 'leaf', tabId: 'c' } }, news: [{ tab: 't', kind: 'prompt', at: Date.now() - 60000, text: 'Fix it' }] };
  state.workspaces = [ws];
  state.activeId = 'w';
  state.chatSides = {};
  state.agenticBar = {};
  state.settings.interface = { ...state.settings.interface, focusChatSides: CONTENTS, showActivity: true };
});

const chat = () => ({ tab, ws, family: [tab, child], prompts: [{ line: { key: 'p', kind: COMPACT_KIND.prompt, text: 'Fix it' }, at: 0 }], at: 0, parts: [], turn: () => [], redraw: () => {} });
const drawn = () => sideHtml('left', chatSides(), chat(), new Set());
const sections = () => [...drawn().matchAll(/data-beside-section="(\w+)"/g)].map(m => m[1]);
const entry = (/** @type {any[]} */ entries, /** @type {string} */ label) => entries.find(e => e.label === label);
const menu = (/** @type {string} */ id) => sideItemEntries(id, () => true);

test('one item has the terminals, the time line and the prompts, and none of them is an item of its own', () => {
  assert.equal([...drawn().matchAll(/data-beside-item=/g)].length, 1);
  assert.deepEqual(sections(), PARTS);
  assert.ok(SIDE_ITEMS.includes('activity') && !SIDE_ITEMS.some((/** @type {string} */ id) => PARTS.includes(id)));
});

test('a part folds to its heading, which says when a terminal needs the user, and that is kept', () => {
  setChatSides(withFolded(chatSides(), 'terminals'));
  assert.deepEqual(sections(), PARTS);
  assert.match(drawn(), /data-beside-fold="terminals" aria-expanded="false"/);
  assert.doesNotMatch(drawn(), /data-focus-tab="c"|class="attn"/);
  child.agent.state = AGENT_STATE.needsInput;
  assert.match(drawn(), /data-beside-fold="terminals"[^]*?class="attn"/);
  assert.deepEqual(sidesFrom(JSON.parse(JSON.stringify(chatSides())), CONTENTS).folded, ['terminals']);
  setChatSides(withFolded(chatSides(), 'terminals'));
  assert.match(drawn(), /data-focus-tab="c"/);
  assert.equal(chatSides().folded, undefined);
});

test('a part is left out from either menu and comes back, but the last one stays', () => {
  entry(menu('terminals'), 'Hide').action();
  assert.deepEqual(sections(), ['timeline']);
  assert.equal(sideOf(chatSides(), 'terminals'), null);
  assert.equal(entry(menu('activity'), 'Terminals').checked, false);
  assert.ok(entry(menu('activity'), 'Time line').disabled && entry(menu('timeline'), 'Hide').disabled);
  entry(smallEntries('activity', true), 'Terminals').action();
  assert.deepEqual(sections(), PARTS);
});

test('the small bar counts the terminals only while they are a part of it', () => {
  assert.match(shelfHtml(['activity'], chat(), ''), /<small>1<\/small>/);
  setChatSides(withPart(chatSides(), 'activity', 'terminals'));
  assert.doesNotMatch(shelfHtml(['activity'], chat(), ''), /<small>/);
});

/** What a start of Termilly makes of what was saved. @param {object | undefined} sides @param {object} [bar] */
function read(sides, bar = {}) {
  state.chatSides = {};
  state.agenticBar = {};
  restore({ version: 1, workspaces: [], ...(sides ? { chatSides: { [CONTENTS]: sides } } : {}), agenticBar: bar });
  return { sides: chatSides(), bar: agenticBar() };
}

test('three saved items become one where the first was, with the parts that showed and how they showed', () => {
  const { sides } = read({ left: ['todo', 'contents'], right: ['terminals', 'plan'], forms: { terminals: 'going' }, off: { timeline: ['times'] } });
  assert.deepEqual(sides, { left: ['todo', 'activity'], right: ['plan'], forms: { terminals: 'going' }, off: { timeline: ['times'] } });
  assert.deepEqual(read({ left: [], right: ['plan', 'timeline', 'terminals', 'contents'], forms: {} }).sides, { left: [], right: ['plan', 'activity'], forms: {} });
  assert.deepEqual(read({ left: ['timeline'], right: [], forms: {} }).sides.off, { activity: ['terminals'], timeline: ['contents'] }, 'no prompts where Contents was off');
  assert.deepEqual(read({ left: ['contents'], right: ['terminals'], forms: { contents: 'marks' } }).sides, { left: ['activity'], right: [], forms: { timeline: 'marks' } });
  assert.deepEqual(read({ left: ['contents', 'timeline'], right: ['terminals'], forms: { contents: 'marks', timeline: 'lines' } }).sides.forms, { timeline: 'lines' });
});

test('sides with none of them, already joined or never changed stay as they are', () => {
  assert.deepEqual(read({ left: ['todo'], right: [], forms: {} }).sides, { left: ['todo'], right: [], forms: {} });
  const now = { left: ['activity'], right: [], forms: {}, off: { activity: ['terminals'] }, folded: ['timeline', 'contents'] };
  assert.deepEqual(read(now).sides, now);
  assert.equal(read(undefined).sides, startOf(CONTENTS));
});

test('small bars of the three: Activity stays beside the chat while any of them stood there, else it is a small bar', () => {
  const beside = read({ left: ['contents', 'timeline'], right: [], forms: {} }, { items: ['terminals', 'todo'], titled: ['terminals'] });
  assert.deepEqual([beside.bar.items, beside.bar.titled, beside.sides.off], [['todo'], [], undefined]);
  assert.equal(sideOf(besideBars(beside.bar, beside.sides), 'activity'), 'left');
  const small = read({ left: ['contents'], right: ['terminals'], forms: {} }, { items: ['todo', 'terminals', 'contents'], titled: ['terminals'] });
  assert.deepEqual([small.bar.items, small.bar.titled], [['todo', 'activity'], ['activity']]);
  const off = read({ left: ['contents'], right: [], forms: {} }, { items: ['todo'], off: ['contents'] });
  assert.deepEqual([off.bar.off, smallBars(off.bar, off.sides, false)], [['activity'], ['todo']]);
  const unchanged = read(undefined, { items: ['terminals', 'todo'] });
  assert.deepEqual(unchanged.bar.items, ['todo'], 'the prompts stood there from the start');
});

test('Quiet edges starts with the marks', () => {
  state.settings.interface = { ...state.settings.interface, focusChatSides: EDGES };
  child.agent.state = AGENT_STATE.working;
  assert.deepEqual(sections(), PARTS);
  assert.match(drawn(), /beside-marks/);
});

// ---- The prompts in the time line ----

const MINUTE = 60000;
const at = (/** @type {number} */ ago) => Date.now() - ago * MINUTE;
const prompt = (/** @type {string} */ text, /** @type {number | null} */ ago, /** @type {number} */ place) => ({ line: { key: text, kind: COMPACT_KIND.prompt, text, at: ago === null ? null : at(ago) }, at: place });
/** @param {any} more */
const line = more => { emit(EVENTS.sidebar); return itemHtml('timeline', chatSides(), { ...chat(), ...more }); };
/** The rows that lead to a prompt: its place in the feed, and whether it's the one being read. @param {string} html */
const leading = html => [...html.matchAll(/class="([^"]*)" data-beside-prompt="(\d+)"/g)].map(m => `${m[2]}${m[1].includes('reading') ? '*' : ''}`);
const names = (/** @type {string} */ html) => [...html.matchAll(/class="beside-name">([^<]*)</g)].map(m => m[1]);
const PROMPTS = () => [prompt('First', 50, 0), prompt('Fix it', 1, 2)];
const LOOKS = ['jobs', 'lines', 'scale'];

test('every prompt of the chat is in the time line once, noted or not, and leads to its place in the chat', () => {
  for (const form of LOOKS) {
    setChatSides(withForm(chatSides(), 'timeline', form));
    assert.deepEqual(leading(line({ prompts: PROMPTS(), at: 1 })), ['2*', '0'], form);
  }
});

test('the parts of the answer being read are under its prompt, fold, and leave with Contents', () => {
  const read = { prompts: PROMPTS(), at: 0, parts: [{ name: 'Why' }, { name: 'How' }] };
  for (const form of ['jobs', 'lines']) {
    setChatSides(withForm(chatSides(), 'timeline', form));
    const html = line(read);
    assert.deepEqual(names(html).slice(-3), ['First', 'Why', 'How'], form);
    assert.match(html, /data-beside-fold="contents" aria-expanded="true"/);
    setChatSides(withFolded(chatSides(), 'contents'));
    assert.doesNotMatch(line(read), /data-beside-part=/);
    assert.match(line(read), /data-beside-fold="contents" aria-expanded="false"/);
    setChatSides(withFolded(chatSides(), 'contents'));
  }
  entry(menu('timeline'), 'Contents').action();
  assert.doesNotMatch(line(read), /data-beside-part=|data-beside-prompt=|data-beside-fold=/);
});

test('the prompt being read shows however far down it is', () => {
  const prompts = Array.from({ length: 30 }, (_, i) => prompt(`Prompt ${i}`, 300 - i * 5, i));
  for (const form of LOOKS) {
    setChatSides(withForm(chatSides(), 'timeline', form));
    assert.ok(leading(line({ prompts, at: 3 })).includes('3*'), form);
    assert.ok(leading(line({ prompts, at: 29 })).length < 20, form);
  }
});

test('prompts without a time keep their order and no time is made up', () => {
  ws.news = [];
  setChatSides(withForm(chatSides(), 'timeline', 'lines'));
  const html = line({ prompts: [prompt('One', null, 0), prompt('Two', null, 1)], at: 1 });
  assert.deepEqual(leading(html), ['1*', '0']);
  assert.doesNotMatch(html, /\d:\d\d|1970/);
});

test('a chat on another computer still has its prompts, and an agent’s own chat has them under that agent', () => {
  ws.remote = 'pc';
  assert.deepEqual(leading(line({ prompts: PROMPTS(), at: 1 })), ['2*', '0']);
  delete ws.remote;
  ws.news = [{ tab: 't', kind: 'prompt', at: at(9), text: 'Lead' }, { tab: 'c', kind: 'start', at: at(8), chat: 't' }, { tab: 'c', kind: 'prompt', at: at(8), text: 'Do this' }];
  const html = line({ tab: child, prompts: [prompt('Do this', 8, 0)], at: 0 });
  assert.deepEqual(leading(html), ['0*']);
  assert.match(html, /data-beside-all="timeline:t:\d+"[^]*>Lead</);
});

test('with lines, an agent’s own prompts are rows too, also one sent while it worked', () => {
  ws.news = [{ tab: 'c', kind: 'start', at: at(8), chat: 't' }, { tab: 'c', kind: 'prompt', at: at(8), text: 'Do this' }];
  setChatSides(withForm(chatSides(), 'timeline', 'lines'));
  const html = line({ tab: child, prompts: [prompt('Do this', 8, 0), prompt('And that', 5, 1)], at: 1, parts: [{ name: 'Why' }] });
  assert.deepEqual(leading(html), ['1*', '0']);
  assert.match(html, /data-beside-part=/);
});

test('of two quick prompts with one noted, each is listed once with its own words', () => {
  const first = prompt('First', 5, 0), second = prompt('Second', 5, 1);
  second.line.at = Number(first.line.at) + 1000;
  ws.news = [{ tab: 't', kind: 'prompt', at: second.line.at, text: 'Second' }];
  assert.deepEqual(names(line({ prompts: [first, second], at: 1 })).sort(), ['First', 'Second']);
});

test('to scale, a block is marked while any prompt in it is the one being read', () => {
  ws.news = [{ tab: 't', kind: 'prompt', at: at(9), text: 'One' }, { tab: 't', kind: 'again', at: at(9) }, { tab: 't', kind: 'prompt', at: at(8), text: 'Two' }, { tab: 't', kind: 'done', at: at(7) }];
  setChatSides(withForm(chatSides(), 'timeline', 'scale'));
  assert.match(line({ prompts: [prompt('One', 9, 0), prompt('Two', 8, 1)], at: 1 }), /tl-block [^"]*reading/);
});

test('as marks there is nothing to leave out', () => {
  setChatSides(withForm(chatSides(), 'timeline', 'marks'));
  assert.ok(entry(menu('timeline'), 'Contents').disabled);
  setChatSides(withForm(chatSides(), 'timeline', 'jobs'));
  assert.ok(!entry(menu('timeline'), 'Contents').disabled);
});

test('only Terminals as a small bar comes back with only them, and other choices in Settings keep what they showed', () => {
  assert.deepEqual(read({ left: ['todo'], right: [], forms: {} }, { items: ['terminals'] }).sides.off, { activity: ['timeline'], timeline: ['contents'] });
  restore({ version: 1, workspaces: [], chatSides: { [EDGES]: { left: ['contents'], right: [], forms: {} } }, agenticBar: { items: ['terminals'] } });
  assert.deepEqual(state.chatSides[EDGES].off, { activity: ['terminals'] });
});
