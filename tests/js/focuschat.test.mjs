// @ts-check
// Tests for a chat in Focus (js/focuschat.js, js/focuschatrules.js, js/chatprompts.js): the lists beside it only where they
// fit and only beside a chat with something in it, the strip while they don't, and what each list holds.
// Run with: node --test tests/js/focuschat.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { made } from './domstub.mjs';

/** The observers made, so a test can tell one a width. @type {((entries: any[]) => void)[]} */
const observers = [];
/** @type {any} */ (globalThis).ResizeObserver = class { /** @param {any} tell */ constructor(tell) { observers.push(tell); } observe() {} unobserve() {} disconnect() {} };

/** What asked for the next frame, for a test that has one. @type {(() => void)[]} */
const frames = [];
const askFrame = (/** @type {() => void} */ next) => { frames.push(next); return 0; };
/** @type {any} */ (globalThis.window).requestAnimationFrame = askFrame;
/** @type {any} */ (globalThis).requestAnimationFrame = askFrame;
/** Only what draws beside the chats: the feed is drawn on frames of its own, which need a page. */
const nextFrame = () => { for (const next of frames.splice(0)) if (String(next).includes('toDraw')) next(); };

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { SETTING_VALUES, AGENT_KIND, AGENT_STATE, COMPACT_KIND, COMPACT_VERB } = await import(`${js}constants.js`);
const { chatWidth, listsFit, sidesShown, marksShown, planOf, totalOf, promptAt, familyLists } = await import(`${js}focuschatrules.js`);
const { ownPrompts } = await import(`${js}chatprompts.js`);
const { focusRoom } = await import(`${js}focuslayer.js`);
const { setWorkspaceView, focusTab } = await import(`${js}panes.js`);
const { WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
const { default: LAYOUT } = await import(`${js}settings/appearancelayout.js`);
const { LAYOUT_TAB } = await import(`${js}themepickerlayout.js`);
const { startOf, withPart } = await import(`${js}focussiderules.js`);
const { chatSides, setChatSides } = await import(`${js}focussidelayout.js`);
await import(`${js}focuschat.js`);

const { focusChatWidth: WIDTH, focusChatSides: SIDES } = SETTING_VALUES;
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
  state.settings.interface = { ...state.settings.interface, focusChatWidth: WIDTH.normal, showActivity: true };
  state.chatSides = {};
  state.settings.changes = { ...state.settings.changes, enabled: true };
  lead = terminal('lead', {
    compactView: SETTING_VALUES.agentView.detailed, interactive: 'claude', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.idle, line: '' },
    compact: { el: element(), lines: [line(COMPACT_KIND.prompt, 'Fix the <cart>'), line(COMPACT_KIND.reply, 'Done')] },
    changes: [{ path: 'D:\\shop\\src\\total.ts', display: 'src\\total.ts', added: 42, removed: 0, at: '' }],
  });
  lead.chatSides = startOf(SIDES.contents);
  shell = terminal('dev server', { openedBy: 'lead' });
  ws = { id: 'w', name: 'shop', color: '#58a6ff', cwd: null, focusId: 'lead', root: { kind: 'split', dir: 'row', ratio: 0.5, a: { kind: 'leaf', tabId: 'lead' }, b: { kind: 'leaf', tabId: 'dev server' } } };
  state.workspaces = [ws];
  state.activeId = 'w';
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
});

test('a chat in Focus has no status bar, and goes down over its room so the terminal keeps its size', () => {
  const css = readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/focuschat.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.focus-body > .pane.compact-on > .pane-body:has(> .compact-view:not(.drawer)) ~ .pane-statusbar { visibility: hidden; }'));
  assert.ok(css.includes('.focus-body .compact-view:not(.drawer) { bottom: var(--bar-room, 0px); }'));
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

test('Settings and the Appearance picker offer every choice of what stands beside the chat', () => {
  for (const html of [LAYOUT.html(), LAYOUT_TAB.html]) {
    const choice = html.split('data-setting="interface.focusChatSides"')[1].split('</button></span>')[0];
    assert.deepEqual([...choice.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...SIDES.all]);
  }
});

test('the marks fit in less room than the sides, and are only there where those don\'t fit', () => {
  const shown = (/** @type {number} */ room, /** @type {string} */ sides) => { const { lists, marks } = sidesShown(room, WIDTH.normal, startOf(sides)); return [lists, marks]; };
  assert.deepEqual([1280, 1279].map(room => shown(room, SIDES.contents)), [[true, false], [false, false]]);
  assert.deepEqual([1280, 1279, 924, 923].map(room => shown(room, SIDES.edges)), [[true, false], [false, true], [false, true], [false, false]]);
  assert.deepEqual([shown(5000, SIDES.none), shown(1000, SIDES.none)], [[true, false], [false, false]]);
});

test('of many prompts those around the one being read have a mark', () => {
  assert.deepEqual([marksShown(3, 1), marksShown(100, 0), marksShown(100, 50), marksShown(100, 99), marksShown(3, -1)], [[0, 3], [0, 40], [30, 70], [60, 100], [0, 3]]);
});

test('the plan is the newest one written, and none once it was cleared', () => {
  const plan = (/** @type {string[]} */ ...steps) => ({ ...line(COMPACT_KIND.tool, 'to do list'), verb: COMPACT_VERB.plan, plan: steps.map(text => ({ text, done: false })) });
  assert.deepEqual(planOf([plan('Old'), line(COMPACT_KIND.reply, 'x'), plan('One', 'Two')]).map((/** @type {any} */ s) => s.text), ['One', 'Two']);
  assert.deepEqual([planOf([plan('Old'), plan()]), planOf([])], [[], []]);
});

test('changed files come to one total, with a file whose lines aren\'t known', () => {
  assert.deepEqual(totalOf([{ added: 2, removed: 1 }, {}, { added: 3 }]), { files: 3, added: 5, removed: 1 });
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
  assert.match(drawn('Time line'), /data-beside-prompt="0"[^>]*title="Fix the &lt;cart&gt;"/);
  assert.match(drawn('>Terminals<'), /data-focus-tab="dev server"/);
  // In no repository: there's no branch to name.
  assert.match(drawn('Changes'), /data-beside-open="changes"[^>]*><span class="beside-name">1 file<\/span><small><span class="cv-add">\+42<\/span><\/small>/);
  roomIs(NARROW_ROOM);
  assert.deepEqual([has('on-page'), has('with-lists')], [true, false]);
});

test('the agent\'s plan is listed with how far it is, and nothing while there is none', () => {
  roomIs(WIDE_ROOM);
  assert.equal(drawn('beside-step'), '');
  lead.compact.lines.push({ ...line(COMPACT_KIND.tool, 'to do list'), verb: COMPACT_VERB.plan, done: true, plan: [{ text: 'Find <it>', done: true }, { text: 'Fix it', done: false }] });
  emit(EVENTS.chatDrawn, lead);
  assert.match(drawn('beside-step'), /Plan 1 of 2<\/p>.*<div class="beside-step done">.*Find &lt;it&gt;.*<div class="beside-step"><i><\/i><span>Fix it/);
});

test('quiet edges: a mark per prompt, only terminals still at it, and the marks alone in less room', () => {
  lead.chatSides = startOf(SIDES.edges);
  roomIs(WIDE_ROOM);
  assert.deepEqual([has('with-lists'), has('with-marks')], [true, false]);
  assert.match(drawn('beside-marks'), /<button class="beside-marks" aria-label="Your prompts"><i[^>]*><\/i><\/button><div class="beside-marklist">/);
  assert.match(drawn('Changes'), /1 file/);
  assert.equal(drawn('>Terminals<'), '');
  shell.agent = { kind: AGENT_KIND.claude, state: AGENT_STATE.working, line: '' };
  emit(EVENTS.tab, shell);
  assert.match(drawn('>Terminals<'), /data-focus-tab="dev server"/);
  roomIs(1000);
  assert.deepEqual([has('with-lists'), has('with-marks')], [false, true]);
});

test('what still goes is listed with the spinner turned off too, which only hides the spinner', () => {
  state.settings.interface = { ...state.settings.interface, showActivity: false };
  lead.chatSides = startOf(SIDES.edges);
  shell.agent = { kind: AGENT_KIND.claude, state: AGENT_STATE.working, line: '' };
  roomIs(WIDE_ROOM);
  assert.match(drawn('>Terminals<'), /data-focus-tab="dev server"/);
  assert.doesNotMatch(drawn('>Terminals<'), /class="activity/);
  shell.agent = null;
  shell.busy = 'node';
  made.length = 0;
  emit(EVENTS.tab, shell);
  assert.equal(drawn('>Changes<'), '', 'a program that runs keeps its row');
  shell.agent = { kind: AGENT_KIND.claude, state: AGENT_STATE.needsInput, line: '' };
  shell.busy = null;
  emit(EVENTS.tab, shell);
  assert.match(drawn('>Terminals<'), /beside-row needs/);
  shell.agent = { kind: AGENT_KIND.claude, state: AGENT_STATE.idle, line: '' };
  emit(EVENTS.tab, shell);
  assert.doesNotMatch(drawn('>Changes<'), />Terminals</);
});

test('a terminal nothing was put beside has nothing there, whatever Settings say for Agentic, and the strip stays at any width', () => {
  delete lead.chatSides;
  state.settings.interface = { ...state.settings.interface, focusChatSides: SIDES.contents };
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  roomIs(WIDE_ROOM);
  assert.deepEqual([has('on-page'), has('strip-beside'), has('with-marks')], [true, false, false]);
  // There's room to add something.
  assert.match(drawn('data-beside-add="left"'), /^<button class="beside-add"/);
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

test('the strip is back when its terminals are taken off the sides', () => {
  roomIs(WIDE_ROOM);
  assert.equal(has('strip-beside'), true);
  setChatSides(withPart(chatSides(lead), 'activity', 'terminals'), lead);
  assert.deepEqual([has('strip-beside'), has('with-lists')], [false, true]);
});

test('Waiting for you beside one chat has a name changed back after a chat without it was shown', () => {
  nextFrame();
  const waits = terminal('other', { wsId: 'x', name: 'First', interactive: 'claude', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.needsInput, line: '' } });
  state.workspaces.push(/** @type {any} */ ({ id: 'x', name: 'docs', color: '#3fb950', cwd: null, focusId: 'other', root: { kind: 'leaf', tabId: 'other' } }));
  const rename = (/** @type {string} */ name) => { waits.name = name; made.length = 0; emit(EVENTS.tab, waits); nextFrame(); };
  lead.chatSides = { left: ['waiting'], right: [], forms: {} };
  roomIs(WIDE_ROOM);
  rename('First');
  focusTab(shell);
  rename('Second');
  focusTab(lead);
  nextFrame();
  rename('First');
  assert.match(drawn('data-beside-item="waiting"'), /First/);
});

/** Lead's chat shows with its widgets, then the chat of a terminal it started. */
function goToChild() {
  Object.assign(shell, {
    compactView: SETTING_VALUES.agentView.detailed, interactive: 'claude', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.idle, line: '' },
    compact: { el: element(), lines: [line(COMPACT_KIND.prompt, 'Run it'), line(COMPACT_KIND.reply, 'Runs')] },
  });
  roomIs(WIDE_ROOM);
  // What changed about it is drawn before it's shown.
  emit(EVENTS.chatSides);
  made.length = 0;
  focusTab(shell);
}
const sidesIn = (/** @type {any} */ tab) => tab.view.body.children.filter((/** @type {any} */ el) => el.className?.startsWith('focus-beside'));

test('a terminal the chat started has the chat\'s own widgets, moved there and not drawn again', () => {
  roomIs(WIDE_ROOM);
  const own = sidesIn(lead);
  assert.equal(own.length, 2);
  goToChild();
  assert.deepEqual(sidesIn(shell).map((/** @type {any} */ el) => own.includes(el)), [true, true]);
  assert.equal(sidesIn(lead).length, 0);
  assert.equal(drawn('data-beside-item'), '');
  assert.deepEqual([has('with-lists'), has('strip-beside'), has('strip-over')], [true, true, true]);
  focusTab(lead);
  assert.deepEqual(sidesIn(lead).map((/** @type {any} */ el) => own.includes(el)), [true, true]);
  assert.equal(drawn('data-beside-item'), '');
  assert.deepEqual([has('strip-beside'), has('strip-over')], [true, false]);
});

test('beside a terminal it started, the chat\'s widgets go on following the chat', () => {
  goToChild();
  lead.changes = [...lead.changes, { path: 'D:\\shop\\b.ts', display: 'b.ts', added: 1, removed: 0, at: '' }];
  emit(EVENTS.changes, lead);
  assert.match(drawn('data-beside-item="changes"'), /2 files/);
});

test('once the one that started it is no chat, a terminal has widgets of its own', () => {
  goToChild();
  const [left] = sidesIn(shell);
  lead.compactView = undefined;
  shell.chatSides = startOf(SIDES.contents);
  emit(EVENTS.chatSides);
  assert.ok(!sidesIn(shell).includes(left) && sidesIn(shell).length === 2);
  assert.match(drawn('data-beside-item="activity"'), /Run it/);
});

test('Esc in the widgets goes to the prompt box of the chat they stand beside', () => {
  goToChild();
  const [left] = sidesIn(shell), gone = /** @type {string[]} */ ([]);
  for (const tab of [lead, shell]) tab.compact.el.querySelector('.cv-input').focus = () => gone.push(tab.id);
  left.dispatch('keydown', { key: 'Escape' });
  assert.deepEqual(gone, [shell.id]);
});

test('what a terminal the chat started pinned shows beside it, with the chat\'s own', () => {
  goToChild();
  shell.sentPrompts = [{ at: 7, id: 'gone', name: 'Helper', prompt: 'Look at it', agent: AGENT_KIND.claude, pinned: { side: 'right', place: 0 } }];
  emit(EVENTS.sentPrompts, shell);
  assert.match(drawn('data-pin="7"'), /Helper/);
  made.length = 0;
  focusTab(lead);
  assert.equal(drawn('data-pin="7"'), '');
});
