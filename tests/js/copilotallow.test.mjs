// Tests for Allow on a GitHub Copilot dialog (src/Termilly.Desktop/wwwroot/js/agentanswer.js, compact.js): the card, the
// notification center and "Allow everything" answer it on its Yes row, wherever the pointer is, and one too tall to
// show whole is paged to its end first (Copilot takes no answer before). Dialogs as Copilot 1.0.128 draws them.
// Run with: node --test tests/js/copilotallow.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { answerAgent, ANSWER } = await import(`${js}/agentanswer.js`);
const { setAllowEverything } = await import(`${js}/alloweverything.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE, CLAUDE_TOOL } = await import(`${js}/constants.js`);

const ENTER = '\r';
const UP = '\x1b[A';
const PAGE_DOWN = '\x1b[6~';
/** Longer than the Chat waits between two looks at the dialog. */
const LOOK_MS = 150;
const FOOTER = '↑/↓ to navigate · pgup/pgdn to scroll · enter to select · esc to cancel';
const UNSEEN = '↓ 3 more lines below · pgdn/space to view before approving';

/** A dialog's rows. @param {{ on?: number, unseen?: string, path?: string }} [how] on: the choice the pointer is on */
function dialog({ on = 1, unseen = '', path = 'D:\\Development\\termilly' } = {}) {
  const choices = ['Yes', 'Yes, and remember these paths for this session', 'No (Esc)'].map((label, i) => `${i + 1 === on ? '❯' : ' '} ${i + 1}. ${label}`);
  const rows = ['Allow path access', `│ ${path} │`, ...(unseen ? [unseen] : []), 'Do you want to allow this?', ...choices, FOOTER];
  return ['', '╭────╮', ...rows.map(row => `│ ${row} │`), '╰────╯', ''];
}

/** The terminal's pane, as much as the Chat asks of one that shows the terminal itself. */
const PANE = { classList: { toggle() {}, contains: () => false }, contains: () => false, querySelector: () => null, querySelectorAll: () => [], ownerDocument: { activeElement: null } };
let tabs = 0;
/** A Copilot terminal that waits on the permission its screen shows. @param {string[]} rows */
function copilotTab(rows) {
  const screen = { rows };
  const listened = () => ({ dispose() {} });
  const term = {
    onWriteParsed: listened, onData: listened, onResize: listened,
    buffer: { active: { baseY: 0, get length() { return screen.rows.length; }, getLine: (/** @type {number} */ y) => ({ translateToString: () => screen.rows[y] }) } },
  };
  const tab = /** @type {any} */ ({ id: `ca${++tabs}`, wsId: 'w1', tags: [], view: { term, el: PANE, body: PANE },
    agent: { state: AGENT_STATE.needsInput, tool: CLAUDE_TOOL.bash, kind: AGENT_KIND.copilot, source: AGENT_SOURCE.hooks, at: Date.now(), askedAt: tabs } });
  state.tabs.set(tab.id, tab);
  // Its hook's word reached the page: the Chat counts the question it waits on.
  emit(EVENTS.agent, tab);
  return { tab, screen };
}

const typed = tab => sentToHost.filter(m => m.type === PAGE.input && m.id === tab.id).map(m => m.data);
const look = () => mock.timers.tick(LOOK_MS);

beforeEach(() => { sentToHost.length = 0; });

test('Allow takes the Yes row the pointer is on', async () => {
  const { tab } = copilotTab(dialog());
  await answerAgent({ pane: tab.id, choice: ANSWER.approve });
  assert.deepEqual(typed(tab), [ENTER]);
  assert.equal(tab.agent.state, AGENT_STATE.working);
});

test('with the pointer on another row, it goes up to Yes first: Enter there would say no', async () => {
  const { tab, screen } = copilotTab(dialog({ on: 3 }));
  await answerAgent({ pane: tab.id, choice: ANSWER.approve });
  assert.deepEqual(typed(tab), [UP + UP]);
  screen.rows = dialog();
  look();
  assert.deepEqual(typed(tab), [UP + UP, ENTER]);
});

test('a dialog too tall to show whole is paged to its end, then answered', async () => {
  const { tab, screen } = copilotTab(dialog({ unseen: UNSEEN }));
  await answerAgent({ pane: tab.id, choice: ANSWER.approve });
  assert.deepEqual(typed(tab), [PAGE_DOWN]);
  screen.rows = dialog({ unseen: '↑ 3 lines above · pgup to scroll up', path: 'D:\\other' });
  look();
  assert.deepEqual(typed(tab), [PAGE_DOWN, ENTER]);
});

test('"Allow everything" turned on answers the dialog waiting the same way', async () => {
  const { tab, screen } = copilotTab(dialog({ on: 2 }));
  setAllowEverything(tab, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(typed(tab), [UP]);
  screen.rows = dialog();
  look();
  assert.deepEqual(typed(tab), [UP, ENTER]);
});

test('Deny is Esc, as before', async () => {
  const { tab } = copilotTab(dialog());
  await answerAgent({ pane: tab.id, choice: ANSWER.reject });
  assert.deepEqual(typed(tab), ['\x1b']);
});
