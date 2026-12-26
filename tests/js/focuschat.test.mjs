// @ts-check
// Tests for a chat in Focus (js/focuschat.js, js/focuschatrules.js, js/chatprompts.js): the lists beside it only where they
// fit and only beside a chat with something in it, the strip while they don't, and what each list holds.
// Run with: node --test tests/js/focuschat.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

/** The observers made, so a test can tell one a width. @type {((entries: any[]) => void)[]} */
const observers = [];
/** @type {any} */ (globalThis).ResizeObserver = class { /** @param {any} tell */ constructor(tell) { observers.push(tell); } observe() {} unobserve() {} disconnect() {} };

/** @type {any} */ (globalThis.window).requestAnimationFrame = () => 0;

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { SETTING_VALUES, AGENT_KIND, AGENT_STATE, COMPACT_KIND } = await import(`${js}constants.js`);
const { chatWidth, listsFit, promptAt, familyLists } = await import(`${js}focuschatrules.js`);
const { ownPrompts } = await import(`${js}chatprompts.js`);
const { focusRoom } = await import(`${js}focuslayer.js`);
const { setWorkspaceView, focusTab } = await import(`${js}panes.js`);
const { WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
const { default: LAYOUT } = await import(`${js}settings/appearancelayout.js`);
const { LAYOUT_TAB } = await import(`${js}themepickerlayout.js`);
await import(`${js}focuschat.js`);

const { focusChatWidth: WIDTH } = SETTING_VALUES;
const WIDE_ROOM = 1500, NARROW_ROOM = 900;
const line = (/** @type {string} */ kind, /** @type {string} */ text) => ({ key: text, kind, text });
const element = () => globalThis.document.createElement('div');

/** @type {any} */ let ws;
/** @type {any} */ let lead;
/** @type {any} */ let shell;

/** @param {string} id @param {object} [more] */
function terminal(id, more = {}) {
  const tab = {
    id, wsId: 'w', name: id, title: '', tags: [], ...more,
    view: { el: element(), body: element(), term: { focus() {}, scrollToBottom() {}, buffer: { active: { viewportY: 0, baseY: 0 } } } },
  };
  state.tabs.set(id, tab);
  return tab;
}

/** The workspace is this wide now. @param {number} width */
const roomIs = width => { for (const tell of observers) tell([{ contentRect: { width } }]); };
const has = (/** @type {string} */ name) => focusRoom(ws).el.classList.contains(name);
/** What a list was last drawn as (js/patchdom.js reads it into a template). @param {string} mark */
const drawn = mark => made.findLast(el => el.tag === 'template' && el.innerHTML.includes(mark))?.innerHTML ?? '';

beforeEach(() => {
  made.length = 0;
  observers.length = 0;
  state.tabs.clear();
  state.settings.interface = { ...state.settings.interface, focusChatWidth: WIDTH.normal };
  state.settings.changes = { ...state.settings.changes, enabled: true };
  lead = terminal('lead', {
    compactView: SETTING_VALUES.agentView.detailed, interactive: 'claude', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.idle, line: '' },
    compact: { el: element(), lines: [line(COMPACT_KIND.prompt, 'Fix the <cart>'), line(COMPACT_KIND.reply, 'Done')] },
    changes: [{ path: 'D:\\shop\\src\\total.ts', display: 'src\\total.ts', added: 42, removed: 0, at: '' }],
  });
  shell = terminal('dev server', { openedBy: 'lead' });
  ws = { id: 'w', name: 'shop', color: '#58a6ff', cwd: null, focusId: 'lead', root: { kind: 'split', dir: 'row', ratio: 0.5, a: { kind: 'leaf', tabId: 'lead' }, b: { kind: 'leaf', tabId: 'dev server' } } };
  state.workspaces = [ws];
  state.activeId = 'w';
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
});

test('each width needs room for a list at both sides', () => {
  assert.deepEqual(WIDTH.all.map(chatWidth), [640, 820, 1080]);
  assert.equal(chatWidth(undefined), chatWidth(WIDTH.default));
  assert.deepEqual([listsFit(1279, WIDTH.normal), listsFit(1280, WIDTH.normal), listsFit(1280, WIDTH.wide)], [false, true, false]);
});

test('Settings and the Appearance picker offer every width', () => {
  for (const html of [LAYOUT.html(), LAYOUT_TAB.html]) {
    const choice = html.split('data-setting="interface.focusChatWidth"')[1].split('</button></span>')[0];
    assert.deepEqual([...choice.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...WIDTH.all]);
  }
});

test('the prompt a feed is at: the last one over its top, the newest at its end', () => {
  const feed = { scrollTop: 500, clientHeight: 400, scrollHeight: 2000 };
  const at = (/** @type {number[]} */ tops, shown = feed) => promptAt(tops.length, (/** @type {number} */ i) => tops[i], shown);
  assert.equal(at([-500, 20, 300]), 1);
  assert.equal(at([100, 300]), 0);
  assert.equal(at([-500, 20, 300], { ...feed, scrollTop: 1600 }), 2);
  assert.equal(at([]), -1);
  // At its end none is measured, and else only a few of many.
  let asked = 0;
  const top = (/** @type {number} */ i) => { asked++; return i * 100 - 5000; };
  assert.equal(promptAt(1000, top, { ...feed, scrollTop: 1600 }), 999);
  assert.equal(asked, 0);
  assert.equal(promptAt(1000, top, feed), 50);
  assert.ok(asked <= 10);
});

test('the user\'s prompts keep their place among all the feed shows', () => {
  const lines = ['/model', 'One', 'A worker reports', 'Two'].map(text => line(COMPACT_KIND.prompt, text));
  lines.splice(2, 0, line(COMPACT_KIND.reply, 'Yes'));
  assert.deepEqual(ownPrompts(lines, (/** @type {string} */ text) => text === 'A worker reports').map((/** @type {any} */ p) => [p.line.text, p.at]), [['One', 0], ['Two', 2]]);
});

test('from a terminal that was started, the one that started it is listed', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(id => ({ id }));
  const lists = (/** @type {string} */ id, family = [a, b, c]) => familyLists(family, id).map((/** @type {any} */ l) => [l.heading, l.tabs.map((/** @type {any} */ t) => t.id).join()]);
  assert.deepEqual(lists('a'), [['Started by it', 'b,c']]);
  assert.deepEqual(lists('b'), [['Started by', 'a'], ['Also started', 'c']]);
  assert.deepEqual(lists('b', [a, b]), [['Started by', 'a']]);
  assert.deepEqual(lists('a', []), []);
});

test('with room, the lists stand beside the chat; without, they go', () => {
  roomIs(WIDE_ROOM);
  assert.deepEqual([has('on-page'), has('with-lists')], [true, true]);
  assert.match(drawn('Your prompts'), /data-beside-prompt="0"[^>]*title="Fix the &lt;cart&gt;"/);
  assert.match(drawn('Started by it'), /data-focus-tab="dev server"/);
  assert.match(drawn('Changed files'), /total\.ts<\/span><small><span class="cv-add">\+42<\/span><\/small>/);
  roomIs(NARROW_ROOM);
  assert.deepEqual([has('on-page'), has('with-lists')], [true, false]);
});

test('with the terminal open under the chat, the strip is back till it closes', () => {
  roomIs(WIDE_ROOM);
  lead.compact.drawer = true;
  emit(EVENTS.chatDrawn, lead);
  assert.deepEqual([has('on-page'), has('with-lists')], [true, false]);
  lead.compact.drawer = false;
  emit(EVENTS.chatDrawn, lead);
  assert.equal(has('with-lists'), true);
});

test('a wider chat leaves no room for them', () => {
  roomIs(WIDE_ROOM);
  state.settings.interface = { ...state.settings.interface, focusChatWidth: WIDTH.wide };
  emit(EVENTS.settings);
  assert.equal(has('with-lists'), false);
});

test('a shell, or an agent\'s Native view, has the strip and no page', () => {
  roomIs(WIDE_ROOM);
  focusTab(shell);
  assert.deepEqual([has('on-page'), has('with-lists')], [false, false]);
  focusTab(lead);
  assert.equal(has('with-lists'), true);
  lead.compactView = undefined;
  emit(EVENTS.chatDrawn, lead);
  assert.deepEqual([has('on-page'), has('with-lists')], [false, false]);
});

test('a new chat has the workspace\'s name over its box, and no lists', () => {
  Object.assign(lead.compact, { lines: [], fresh: true });
  roomIs(WIDE_ROOM);
  assert.equal(has('with-lists'), false);
  assert.match(drawn('ew-title'), /<h3 class="ew-title">shop<\/h3>/);
});
