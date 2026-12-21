// Tests for when startup.log notes a resumed agent's terminal on screen (src/Termilly.Desktop/wwwroot/js/resuming.js):
// once both its agent is back and its terminal is open, whichever comes last, and only once.
// Run with: node --test tests/js/resumeshown.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { startResuming, shownBack, heardFromShell } = await import(`${js}/resuming.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_KIND } = await import(`${js}/constants.js`);

let tabs = 0;
/** @param {boolean} opened */
function resumingTab(opened, kind = AGENT_KIND.claude) {
  const id = `r${++tabs}`;
  const tab = /** @type {any} */ ({ id, profile: 'pwsh', name: null, view: opened ? { el: null, term: { scrollToBottom() {} } } : { el: null } });
  state.tabs.set(id, tab);
  startResuming(tab, 's1', kind);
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
  heardFromShell(tab, `${RULE}\r\n❯ `);
  tab.view.term.written();
  // Its status line drawn again meanwhile doesn't put it off.
  mock.timers.tick(60);
  tab.view.term.written();
  mock.timers.tick(60);
  assert.equal(backCount(tab), 1);
  assert.equal(tab.resuming, null);
});

test('the prompt box in a terminal’s saved output doesn’t end its resume: only one its shell draws does', () => {
  const tab = resumingTab(true);
  tab.view.term = screenTerm(['● Done.', RULE, '❯ ', RULE, '  ? for shortcuts']);
  tab.interactive = 'claude.exe';
  emit(EVENTS.tab, tab);
  tab.view.term.written();
  mock.timers.tick(300);
  assert.equal(backCount(tab), 0, 'last session’s box, written back from the save');
  heardFromShell(tab, '\u001b[?25l\u001b[3;1H');
  tab.view.term.written();
  mock.timers.tick(300);
  assert.equal(backCount(tab), 0, 'output that only moves the cursor leaves it last session’s');
  heardFromShell(tab, `${RULE}\r\n❯ `);
  tab.view.term.written();
  mock.timers.tick(150);
  assert.equal(backCount(tab), 1);
});

test('a resuming Claude that draws a plain > for its prompt box (Windows, no TERM) is back once it shows, its output in parts', () => {
  const tab = resumingTab(true);
  tab.view.term = screenTerm(['Resuming…']);
  tab.interactive = 'claude.exe';
  emit(EVENTS.tab, tab);
  tab.view.term.lines = ['● Done.', RULE, '>', RULE, '  ? for shortcuts'];
  heardFromShell(tab, '> an earlier prompt\r\n');
  tab.view.term.written();
  mock.timers.tick(150);
  assert.equal(backCount(tab), 0, 'a prompt in the conversation is not the box');
  heardFromShell(tab, RULE);
  heardFromShell(tab, '\r\n> \u001b[138C');
  tab.view.term.written();
  mock.timers.tick(150);
  assert.equal(backCount(tab), 1);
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

test('an early-started Claude whose page shows nothing yet waits for its box or its hook, not for quiet', () => {
  const id = `r${++tabs}`;
  const tab = /** @type {any} */ ({ id, profile: 'pwsh', name: null, view: { el: null, term: screenTerm(['Resuming…']) } });
  state.tabs.set(id, tab);
  startResuming(tab, 's1', AGENT_KIND.claude, true);
  tab.interactive = 'claude.exe';
  emit(EVENTS.tab, tab);
  mock.timers.tick(3000);
  assert.equal(backCount(tab), 0, 'its shell isn’t the page’s yet: quiet says nothing');
  agentBack(tab);
  assert.equal(backCount(tab), 1);
});

test('a full scrollback only needs enough rows for the comparison suffix', () => {
  const tab = resumingTab(true);
  const term = tab.view.term = screenTerm(Array(200).fill('a '.repeat(80)));
  const read = mock.fn(term.buffer.active.getLine);
  term.buffer.active.getLine = read;
  emit(EVENTS.commandStarted, tab);
  assert.equal(read.mock.callCount(), 5);
});

test('Codex unlocks at a stable input line despite status updates, ignoring a transient mark', () => {
  const tab = resumingTab(true, AGENT_KIND.codex);
  const term = tab.view.term = screenTerm(['Loading']);
  tab.interactive = 'codex.exe';
  emit(EVENTS.tab, tab);
  mock.timers.tick(1200);
  assert.ok(tab.resuming);
  term.lines = ['› '];
  term.written();
  mock.timers.tick(50);
  term.lines = ['Loading'];
  term.written();
  mock.timers.tick(70);
  assert.ok(tab.resuming);
  term.lines = ['› ', 'Starting MCP'];
  term.written();
  mock.timers.tick(60);
  term.lines[1] = 'Connected';
  term.written();
  mock.timers.tick(60);
  assert.equal(backCount(tab), 1);
  assert.equal(tab.resuming, null);
});

test('terminal probes get answers through the cover while keystrokes stay blocked', async () => {
  const { isTerminalReply } = await import('../../src/Termilly.Desktop/wwwroot/js/terminals.js');
  for (const reply of ['\x1b]11;rgb:0123/abcd/FFFF\x1b\\', '\x1b]10;rgb:0000/aaaa/bbbb\x07', '\x1b[?2026;1$y', '\x1b[0n', '\x1b[2;3R']) {
    assert.ok(isTerminalReply(reply), reply);
  }
  for (const key of ['\x1b', '\x1b[A', '\x1b[15~', '\x1b]11;?\x07', '\x1b[0ntext']) assert.equal(isTerminalReply(key), false);
});
