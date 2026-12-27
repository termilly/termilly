// @ts-check
// Tests for an agent that asks something as it starts, before its first report (js/startasks.js): Codex's "Trust this
// folder?". Its mark says it needs the user, as its Chat card shows, until it's answered. Screen as Codex 0.177 draws it.
// Run with: node --test tests/js/startasks.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

// xterm and its add-ons as stand-ins that take any call: the page's modules look for them.
/** @returns {any} */
const anything = () => new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : anything()), apply: () => anything(), construct: () => anything(), set: () => true });
for (const name of ['Terminal', 'FitAddon', 'ImageAddon', 'SearchAddon', 'SerializeAddon', 'Unicode11Addon', 'UnicodeGraphemesAddon', 'WebLinksAddon', 'WebglAddon', 'ClipboardAddon']) /** @type {any} */ (globalThis)[name] ??= anything();

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, activityOf, EVENTS, ACTIVITY } = await import(`${js}store.js`);
const { listActivityOf } = await import(`${js}listactivity.js`);
const { AGENT_STATE, AGENT_SOURCE } = await import(`${js}constants.js`);
await import(`${js}startasks.js`);

/** How long the module waits for the screen to settle, and some. */
const SETTLED_MS = 250;
const TRUST = [
  '', '',
  '  Trust this folder? Codex can read, edit, and run files here, subject to your permission settings.',
  '',
  '  Folder access',
  '  D:\\Development\\termilly-site',
  '',
  '› 1. Trust and continue',
  '  2. Back to Agent Command Center',
  '',
  '  Press enter to continue',
];
const CLAUDE_TRUST = ['', '', ' Do you trust the files in this folder?', '', ' ❯ 1. Yes, I trust this folder', '   2. No, exit', '', ' Enter to confirm · Esc to exit'];
const PROMPT = ['', '› Ask Codex anything', '', '  gpt-5 · 100% left'];

/** @type {string[]} */ let rows;
/** @type {(() => void)[]} */ let parsed;
/** @type {((data: string) => void)[]} */ let typed;

/** A terminal whose screen is `rows`. */
const term = () => {
  const active = { type: 'normal', viewportY: 0, baseY: 0, cursorX: 0, get cursorY() { return Math.max(0, rows.findIndex(r => /^\s*[›❯]/.test(r))); }, get length() { return rows.length; },
    getLine: (/** @type {number} */ i) => (rows[i] === undefined ? undefined : { isWrapped: false, length: rows[i].length, translateToString: () => rows[i], getCell: () => undefined }) };
  return new Proxy(/** @type {any} */ ({ rows: 24, cols: 120, buffer: { active }, modes: {},
    onWriteParsed: (/** @type {() => void} */ fn) => { parsed.push(fn); return { dispose() {} }; },
    onData: (/** @type {(data: string) => void} */ fn) => { typed.push(fn); return { dispose() {} }; } }),
  { get: (target, key) => target[key] ?? (() => ({ dispose() {} })) });
};

/** @type {any} */ let tab;
function draws(/** @type {string[]} */ now) {
  rows = now;
  for (const fn of parsed) fn();
  mock.timers.tick(SETTLED_MS);
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  rows = [];
  parsed = [];
  typed = [];
  const el = () => globalThis.document.createElement('div');
  tab = { id: 't1', wsId: 'w1', tags: [], profile: 'codex', interactive: 'codex', agent: null, view: { el: el(), body: el(), header: el(), term: term() } };
  state.tabs.clear();
  state.tabs.set('t1', tab);
  state.workspaces = [{ id: 'w1', name: 'one', color: '#58a6ff', root: { kind: 'leaf', tabId: 't1' } }];
  state.activeId = 'w1';
  emit(EVENTS.terminalOpened, tab);
});

test('Codex asking whether to trust the folder needs the user, in its pane and in the sidebar', () => {
  draws(TRUST);
  assert.equal(activityOf(tab)?.kind, ACTIVITY.needs);
  assert.equal(listActivityOf(tab)?.kind, ACTIVITY.needs);
});

test('so does Claude Code, asking before its first report', () => {
  tab.interactive = 'claude';
  draws(CLAUDE_TRUST);
  assert.equal(activityOf(tab)?.kind, ACTIVITY.needs);
});

test('a bell that was seen meanwhile doesn’t take the mark: the question still waits', () => {
  tab.agent = { state: AGENT_STATE.idle, kind: 'codex', source: AGENT_SOURCE.alert, at: 1 };
  draws(TRUST);
  assert.equal(activityOf(tab)?.kind, ACTIVITY.needs);
});

test('answered, it no longer does', () => {
  draws(TRUST);
  draws(PROMPT);
  assert.equal(activityOf(tab), null);
});

test('a question drawn before the host saw which program runs counts once it did', () => {
  tab.interactive = null;
  draws(TRUST);
  assert.equal(activityOf(tab), null);
  tab.interactive = 'codex';
  emit(EVENTS.tab, tab);
  mock.timers.tick(SETTLED_MS);
  assert.equal(activityOf(tab)?.kind, ACTIVITY.needs);
});

test('the agent gone, or reporting for itself, the question on the screen says nothing', () => {
  draws(TRUST);
  tab.interactive = null;
  assert.equal(activityOf(tab), null);
  tab.interactive = 'codex';
  tab.agent = { state: AGENT_STATE.idle, kind: 'codex', source: AGENT_SOURCE.hooks, at: 1 };
  assert.equal(activityOf(tab), null);
});

test('a list the user opened after pressing Enter isn’t a question', () => {
  draws(PROMPT);
  mock.timers.tick(1000);
  for (const fn of typed) fn('\r');
  draws(TRUST);
  assert.equal(activityOf(tab), null);
});
