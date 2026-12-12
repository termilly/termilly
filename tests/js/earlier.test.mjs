// Tests for a terminal's earlier output (src/Termilly.Desktop/wwwroot/js/earlier.js): a shell's lines are kept for
// search as a program wipes them; an agent's aren't (its chat is in its own files), nor read at all while it runs.
// Run with: node --test tests/js/earlier.test.mjs
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
await import(`${js}/earlier.js`);
const { PAGE, HOST } = await import(`${js}/protocol.js`);
const { receiveFromHost } = await import(`${js}/host.js`);
const { AGENT_KIND } = await import(`${js}/constants.js`);

const ERASE_SCREEN = 2;
let tabs = 0;

/** An open terminal in a workspace showing `rows`, with its line reads counted. @param {string[]} rows */
function terminal(rows) {
  const tab = /** @type {any} */ ({ id: `t${++tabs}`, wsId: 'w1', profile: 'pwsh', reads: 0 });
  const normal = {
    get length() { return rows.length; },
    get baseY() { return 0; },
    get cursorY() { return rows.length; },
    getLine: (/** @type {number} */ y) => { tab.reads++; return rows[y] === undefined ? undefined : { isWrapped: false, translateToString: () => rows[y] }; },
  };
  const term = {
    rows: 24, options: { scrollback: 1000 }, buffer: { normal, active: { type: 'normal' } },
    registerMarker: (/** @type {number} */ offset) => ({ line: rows.length + offset, isDisposed: false, dispose() { this.isDisposed = true; } }),
    onLineFeed: (/** @type {() => void} */ f) => { tab.lineFeed = f; },
    parser: { registerCsiHandler: (/** @type {any} */ _id, /** @type {(p: number[]) => boolean} */ f) => { tab.wipe = () => f([ERASE_SCREEN]); } },
  };
  tab.view = { term };
  tab.rows = rows;
  state.tabs.set(tab.id, tab);
  emit(EVENTS.terminalOpened, tab);
  return tab;
}

/** Lets what was queued go to the host: its kept lines answered (none), the slices' turns taken. */
async function settle() {
  for (let i = 0; i < 6; i++) {
    for (const m of sentToHost.filter(m => m.type === PAGE.earlierTail && !m.answered)) {
      m.answered = true;
      receiveFromHost({ type: HOST.earlierTail, requestId: m.requestId, lines: [] });
    }
    await new Promise(resolve => setImmediate(resolve));
    mock.timers.tick(1);
  }
}

/** The lines sent to be kept for a terminal. @param {any} tab */
const kept = tab => sentToHost.filter(m => m.type === PAGE.earlierAdd && m.id === tab.id).flatMap(m => m.lines);

/** @param {any} tab */
function agentStarts(tab) {
  tab.agent = { source: 'hooks', kind: AGENT_KIND.claude, session: 's1' };
  emit(EVENTS.agent, tab);
}

/** @param {any} tab */
function agentExits(tab) {
  tab.agent = null;
  emit(EVENTS.agent, tab);
}

beforeEach(() => {
  sentToHost.length = 0;
  state.settings.session.saveOutput = true;
});

test('a shell terminal wiped keeps what it showed', async () => {
  const tab = terminal(['PS> dir', 'file.txt']);
  tab.wipe();
  await settle();
  assert.deepEqual(kept(tab), ['PS> dir', 'file.txt']);
});

test('an agent terminal wiped keeps nothing, and its rows are not read', async () => {
  const tab = terminal([]);
  agentStarts(tab);
  tab.rows.push('● I will fix the login page', '● Done');
  tab.reads = 0;
  tab.wipe();
  tab.lineFeed();
  await settle();
  assert.deepEqual(kept(tab), []);
  assert.equal(tab.reads, 0);
});

test('an agent started in a shell: what the shell showed before is kept, the agent\'s output after is not', async () => {
  const tab = terminal(['PS> npm test', '12 passing']);
  agentStarts(tab);
  tab.rows.push('● Reading the tests');
  tab.wipe();
  await settle();
  assert.deepEqual(kept(tab), ['PS> npm test', '12 passing']);
});

test('an agent that exits on its full screen is passed over once the screen of the shell is back', async () => {
  const tab = terminal(['PS> codex']);
  agentStarts(tab);
  await settle();
  sentToHost.length = 0;
  tab.rows.push('agent output left behind');
  tab.view.term.buffer.active.type = 'alternate';
  agentExits(tab);
  tab.view.term.buffer.active.type = 'normal';
  tab.lineFeed();
  tab.rows.push('PS> dir');
  tab.wipe();
  await settle();
  assert.deepEqual(kept(tab), ['PS> dir']);
});

test('after the agent exits the shell is kept again, from there', async () => {
  const tab = terminal(['PS> claude']);
  agentStarts(tab);
  await settle();
  sentToHost.length = 0;
  tab.rows.push('● Fixed it', '● Bye');
  agentExits(tab);
  tab.rows.push('PS> git status', 'nothing to commit');
  tab.wipe();
  await settle();
  assert.deepEqual(kept(tab), ['PS> git status', 'nothing to commit']);
});
