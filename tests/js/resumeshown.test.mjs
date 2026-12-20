// Tests for when startup.log notes a resumed agent's terminal on screen (src/Termilly.Desktop/wwwroot/js/resuming.js):
// once both its agent is back and its terminal is open, whichever comes last, and only once.
// Run with: node --test tests/js/resumeshown.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { startResuming, shownBack } = await import(`${js}/resuming.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_KIND } = await import(`${js}/constants.js`);

let tabs = 0;
/** @param {boolean} opened */
function resumingTab(opened) {
  const id = `r${++tabs}`;
  const tab = /** @type {any} */ ({ id, profile: 'pwsh', name: null, view: opened ? { el: null, term: { scrollToBottom() {} } } : { el: null } });
  state.tabs.set(id, tab);
  startResuming(tab, 's1', AGENT_KIND.claude);
  return tab;
}

/** @param {any} tab */
const onScreen = tab => sentToHost.filter(m => m.type === PAGE.startupStep && m.step.startsWith(`resume ${tab.id}: on screen`)).length;
/** @param {any} tab */
const agentBack = tab => { tab.agent = { source: 'hooks', kind: AGENT_KIND.claude }; emit(EVENTS.agent, tab); };

beforeEach(() => { sentToHost.length = 0; });

test('a terminal open when its agent comes back is on screen then', () => {
  const tab = resumingTab(true);
  agentBack(tab);
  assert.equal(onScreen(tab), 1);
});

test('an agent back before its terminal opened is on screen once the terminal opens, and only once', () => {
  const tab = resumingTab(false);
  agentBack(tab);
  assert.equal(onScreen(tab), 0);
  tab.view.term = { scrollToBottom() {} };
  shownBack(tab);
  shownBack(tab);
  assert.equal(onScreen(tab), 1);
});

test('a terminal that opens while its agent still resumes is not on screen yet', () => {
  const tab = resumingTab(true);
  shownBack(tab);
  assert.equal(onScreen(tab), 0);
});

test('an agent back while its terminal still writes its saved output is on screen once that is in', async () => {
  const { outputComing } = await import(`${js}/resuming.js`);
  const tab = resumingTab(true);
  outputComing(tab);
  agentBack(tab);
  assert.equal(onScreen(tab), 0);
  shownBack(tab, true);
  assert.equal(onScreen(tab), 1);
});

/** A terminal whose screen shows these rows, and that tells of what's written into it. @param {string[]} lines */
function screenTerm(lines) {
  const term = /** @type {any} */ ({ lines, written: () => {}, scrollToBottom() {}, rows: lines.length });
  term.buffer = { active: { get length() { return term.lines.length; }, baseY: 0, cursorY: 0, getLine: y => (y < term.lines.length ? { translateToString: () => term.lines[y], isWrapped: false } : undefined) } };
  term.onWriteParsed = cb => { term.written = cb; return { dispose() {} }; };
  return term;
}
const RULE = '─'.repeat(40);
/** @param {any} tab */
const backCount = tab => sentToHost.filter(m => m.type === PAGE.startupStep && m.step.startsWith(`resume ${tab.id}: agent back`)).length;

test('a resuming Claude is back once its prompt box shows, before its hooks report in', () => {
  const tab = resumingTab(true);
  tab.view.term = screenTerm(['Resuming…']);
  tab.interactive = 'claude.exe';
  emit(EVENTS.tab, tab);
  mock.timers.tick(150);
  assert.equal(backCount(tab), 0);
  tab.view.term.lines = ['● Done.', RULE, '❯ ', RULE, '  ? for shortcuts'];
  tab.view.term.written();
  // Its status line drawn again meanwhile doesn't put it off.
  mock.timers.tick(60);
  tab.view.term.written();
  mock.timers.tick(60);
  assert.equal(backCount(tab), 1);
  assert.equal(tab.resuming, null);
});

test('a resuming Claude with no prompt box yet waits for it, not for its screen to go quiet', () => {
  const tab = resumingTab(true);
  tab.view.term = screenTerm(['Resuming…']);
  tab.interactive = 'claude.exe';
  emit(EVENTS.tab, tab);
  mock.timers.tick(1200);
  assert.equal(backCount(tab), 0);
  assert.ok(tab.resuming);
});
