// @ts-check
// Tests for handing a chat's work to another agent in the same chat (js/handover.js, js/agentswitch.js, js/chatearlier.js),
// with the host and both agents made up: what is typed into the terminal, what the chat, the title bar and the box name,
// and the way back when the other agent can't take over.
// Run with: node --test tests/js/handover.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { hostAnswers, sentToHost } from './domstub.mjs';

/** @returns {any} */
const anything = () => new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : anything()), apply: () => anything(), construct: () => anything(), set: () => true });
for (const name of ['Terminal', 'FitAddon', 'ImageAddon', 'SearchAddon', 'SerializeAddon', 'Unicode11Addon', 'UnicodeGraphemesAddon', 'WebLinksAddon', 'WebglAddon', 'ClipboardAddon']) /** @type {any} */ (globalThis)[name] ??= anything();
// The one a hidden run's output is read with keeps its text, on one row.
/** @type {any} */ (globalThis).Terminal = class {
  /** @param {string} text @param {() => void} done */
  write(text, done) {
    this.buffer = { active: { length: 1, getLine: (/** @type {number} */ y) => (y ? undefined : { isWrapped: false, translateToString: () => text }) } };
    done();
  }
  dispose() {}
};

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, tabTitle, agentChanged, runningAgent, saveNow } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { listActivityOf } = await import(`${js}listactivity.js`);
const { handOver, handOverOf, callOff, isHandingOver } = await import(`${js}handover.js`);
const { chatForComputers } = await import(`${js}phonechat.js`);
const { chatKind, chatSession } = await import(`${js}chatagent.js`);
const { shownModelName } = await import(`${js}modelpicker.js`);
const { earlierLines, keepEarlier } = await import(`${js}chatearlier.js`);
const { typeExit } = await import(`${js}agentexit.js`);
const { agentSessionOf, restartAgentSessionOf, closedAgentSessionOf } = await import(`${js}agentsession.js`);
const { tabBadgeHtml } = await import(`${js}ui.js`);
const { withVariable } = await import(`${js}quoting.js`);
const { isBrief, briefFrom, briefText, staysCovered, stepsFor, progressOf, STEP } = await import(`${js}handoverrules.js`);
const { withSentPrompts } = await import(`${js}sentlines.js`);

const SESSION = '11112222-aaaa-bbbb-cccc-333344445555';
const NEXT = '99998888-aaaa-bbbb-cccc-333344445555';
const STEP_MS = 250;
const PROGRAM_NEVER_MS = 61_000;

/** An empty screen; it takes any listener. */
const listens = () => ({ dispose() {} });
const SCREEN = { focus() {}, scrollToBottom() {}, onWriteParsed: listens, onData: listens, onResize: listens, onKey: listens, onScroll: listens, cols: 80, rows: 24, buffer: { active: { viewportY: 0, baseY: 0, cursorY: 0, length: 0, getLine: () => null } } };

// The stand-in page has no frames: nothing is drawn, and what draws asks for one.
/** @type {any} */ (globalThis).requestAnimationFrame ??= () => 0;
/** @type {any} */ (globalThis).window.requestAnimationFrame ??= () => 0;

// The page's clock goes with its timers.
let clock = Date.now();
Date.now = () => clock;

/** @type {any} */ let tab;
/** Each test's terminal has an id of its own: one left midway goes on typing. */
let count = 0;
/** @type {boolean} */ let codexStarts;
/** Whether it says that its turns begin. @type {boolean} */ let codexReports;
/** Whether its first turn ends at once. @type {boolean} */ let codexAnswers;
/** What was typed into the terminal, without the paste's marks. */
const typed = () => sentToHost.filter(m => m.type === 'input' && m.id === tab.id).map(m => m.data.replace(/\x1b\[20[01]~/g, ''));

/** The new agent's turn ends. */
function turnEnds() {
  tab.agent = { ...tab.agent, state: 'done' };
  agentChanged(tab);
}

/** The terminal: its agents leave at /exit, and start at their commands. @param {any} m */
function terminal(m) {
  if (m.id !== tab.id) return null;
  const line = m.data;
  if (line === '/exit') {
    tab.agent = null;
    tab.interactive = null;
    agentChanged(tab);
  } else if (/codex\b.*\r$/.test(line) && codexStarts) {
    tab.interactive = 'codex';
    // At its prompt: a real one shows its input line, which the made-up screen doesn't have.
    tab.agent = { state: 'idle', kind: 'codex', source: 'hooks' };
    agentChanged(tab);
  } else if (line.includes('Handed over from') && codexReports) {
    tab.agent = { state: 'working', kind: 'codex', source: 'hooks', session: NEXT, hadTurn: true };
    agentChanged(tab);
    if (codexAnswers) turnEnds();
  } else if (/claude --resume/.test(line)) {
    tab.interactive = 'claude';
  }
  return null;
}

/** Lets the page's timers and answers run. @param {number} ms @param {() => boolean} [until] */
async function pass(ms, until = () => false) {
  for (let gone = 0; gone < ms && !until(); gone += STEP_MS) {
    clock += STEP_MS;
    mock.timers.tick(STEP_MS);
    for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve));
  }
}

beforeEach(() => {
  sentToHost.length = 0;
  codexStarts = true;
  codexAnswers = true;
  codexReports = true;
  state.tabs.clear();
  const el = () => globalThis.document.createElement('div');
  tab = {
    id: `t${++count}`, wsId: 'w1', name: null, tags: [], profile: 'claude', startCwd: '/app', cwd: '/app', interactive: 'claude', startedAt: 1, hooksOn: true,
    start: { output: null, command: null, resumeSession: null, done: true },
    taskNames: [{ session: SESSION, name: 'Gift cards' }], claude: { usage: null, context: null, model: 'claude-opus-5-5' },
    view: { el: el(), body: el(), header: el(), term: SCREEN },
    agent: { state: 'done', kind: 'claude', source: 'hooks', session: SESSION, folder: '/app', at: 1, hadTurn: true },
  };
  // The box the stand-in page makes starts empty.
  state.tabs.set(tab.id, tab);
  state.workspaces = [{ id: 'w1', name: 'one', color: '#58a6ff', cwd: '/app', focusId: tab.id, root: { kind: 'leaf', tabId: tab.id } }];
  state.activeId = 'w1';
  state.settings.agents.nameByTask = true;
  state.profiles = [{ id: 'claude', name: 'Claude Code', startCommand: 'claude', icon: 'claude', shellIcon: 'powershell', source: 'local' }];
  hostAnswers({
    input: terminal,
    'schedule:run': m => { queueMicrotask(() => receiveFromHost({ type: 'schedule:ended', runId: m.runId, tail: JSON.stringify({ type: 'result', result: 'Goal: gift cards', is_error: false }), error: null, stopped: false })); return null; },
    'handover:recent': () => ({ type: 'handover:recentturns', turns: [{ who: 'you', text: 'Add gift cards' }], total: 4, problem: null }),
    'compact:session': () => ({ type: 'compact:sessionlines', lines: [{ key: 'u1', kind: 'prompt', text: 'Add gift cards', done: true, at: 1 }, { key: 'x', kind: 'tool', text: 'npm test', done: false }] }),
  });
});

const codex = { agent: 'codex', model: 'gpt-6.1-sol', effort: 'high' };

test('the other agent takes over in the same terminal, and no other one opens', async () => {
  handOver(tab, codex);
  await pass(60_000, () => !handOverOf(tab));
  assert.equal(handOverOf(tab), null);
  assert.deepEqual([...state.tabs.keys()], [tab.id]);
  const lines = typed();
  const command = lines.find(line => line.includes('codex')) ?? '';
  assert.match(command, /^\$env:TERMILLY_HANDED='1'; codex -m gpt-6\.1-sol .*high.*\r$/);
  assert.ok(lines.indexOf('/exit') >= 0 && lines.indexOf('/exit') < lines.indexOf(command), 'the first agent ends before');
  assert.ok(lines.some(line => line.startsWith('[Termilly] Handed over from Claude. ') && line.includes('Goal: gift cards')));
});

test('the title bar and the box name the new agent, and the chat keeps its name', async () => {
  handOver(tab, codex);
  await pass(60_000, () => !handOverOf(tab));
  assert.equal(chatKind(tab), 'codex');
  assert.match(tabBadgeHtml(tab), /Codex is running here/);
  assert.match(shownModelName(tab, 'codex'), /6\.1/i);
  assert.doesNotMatch(shownModelName(tab, 'codex'), /opus/i);
  assert.equal(tab.handing, null);
  // main.js hears the brief as a prompt: js/taskname.js keeps the name for the new session.
  const { taskNameReport } = await import(`${js}taskname.js`);
  taskNameReport(tab, { event: 'UserPromptSubmit', prompt: '[Termilly] Handed over from Claude. You go on' });
  assert.equal(tabTitle(tab), 'Gift cards');
});

test('while no agent runs the chat, its name and its conversation stay', async () => {
  codexStarts = false;
  handOver(tab, codex);
  await pass(60_000, () => !runningAgent(tab));
  assert.equal(runningAgent(tab), null);
  assert.equal(chatKind(tab), 'claude');
  assert.equal(tabTitle(tab), 'Gift cards');
  assert.equal(agentSessionOf(tab)?.agentSession, SESSION, 'a restart just now brings the conversation back');
});

test('the chat stays on its conversation until the other agent has the work', async () => {
  /** @type {(string | null)[]} */
  const seen = [];
  tab.start.resumeSession = 'an-older-one';
  handOver(tab, codex);
  await pass(60_000, () => {
    if (tab.handing?.talk) seen.push(chatSession(tab));
    return !handOverOf(tab);
  });
  assert.deepEqual([...new Set(seen)], [SESSION]);
  assert.equal(chatSession(tab), NEXT);
});

test('it goes on until the new agent answers, with the chat already its own', async () => {
  codexAnswers = false;
  tab.compactView = 'compact';
  handOver(tab, codex);
  await pass(60_000, () => handOverOf(tab)?.step === STEP.working);
  await pass(5000);
  assert.equal(handOverOf(tab)?.step, STEP.working);
  assert.equal(tab.handing, null, 'the work is the new agent’s: a restart brings that one back');
  assert.equal(tab.takingOver, true);
  assert.equal(listActivityOf(tab), null);
  assert.equal(tab.agent.state, 'working');
  receiveFromHost({ type: 'compact:lines', id: tab.id, session: NEXT, reset: true, lines: [{ key: 'b', kind: 'prompt', text: 'Handed over', done: true }] });
  await pass(1000);
  assert.ok(handOverOf(tab), 'what it was given is no answer');
  receiveFromHost({ type: 'compact:lines', id: tab.id, session: NEXT, reset: false, lines: [{ key: 'r', kind: 'reply', text: 'I’ll read the files', done: true }] });
  agentChanged(tab);
  await pass(STEP_MS);
  assert.equal(handOverOf(tab), null);
  assert.equal(tab.takingOver, false);
  assert.ok(listActivityOf(tab), 'activity returns after the first reply');
});

test('the workspace omits handoff activity but still shows requests for input', () => {
  const switching = { ...tab, handing: { here: 'claude', to: 'codex' }, busy: 'codex', agent: null };
  assert.equal(listActivityOf(switching), null);
  for (const state of ['working', 'done', 'error']) {
    assert.equal(listActivityOf({ ...switching, agent: { kind: 'codex', state } }), null);
  }
  assert.ok(listActivityOf({ ...switching, agent: { kind: 'codex', state: 'needs-input' } }));
});

test('the line counts only the steps that are over', () => {
  const steps = stepsFor({ talk: true, text: false });
  assert.deepEqual(steps, [STEP.writing, STEP.starting, STEP.giving, STEP.working]);
  assert.deepEqual(progressOf(steps, STEP.writing), { at: 1, of: 4, done: 0 });
  assert.deepEqual(progressOf(steps, STEP.working), { at: 4, of: 4, done: 0.75 });
  assert.equal(progressOf(steps, STEP.back), null);
  assert.deepEqual(stepsFor({ talk: false, text: false }), [STEP.starting], 'an empty chat has nothing to sum up or give');
});

test('the terminal stays covered while Termilly types into it, except for what the new agent asks', () => {
  const quiet = { to: 'codex', runs: 'claude', giving: false, asks: false, ownScreen: false, entered: false };
  assert.ok(staysCovered({ ...quiet, entered: true }), 'the first agent’s /exit');
  assert.ok(staysCovered({ ...quiet, runs: null }), 'the shell’s command');
  assert.ok(staysCovered({ ...quiet, runs: 'codex' }), 'the brief');
  assert.ok(!staysCovered({ ...quiet, runs: 'codex', asks: true }));
  assert.ok(!staysCovered({ ...quiet, runs: 'codex', ownScreen: true }));
  assert.ok(!staysCovered({ ...quiet, runs: 'codex', entered: true }), 'the user works in it');
  assert.ok(staysCovered({ ...quiet, runs: 'codex', entered: true, giving: true }), 'the brief, after a setup the user went through');
  assert.ok(!staysCovered({ ...quiet, runs: 'codex', giving: true, asks: true }));
});

test('an agent slow to say its turn began is still waited for, but not for ever', async () => {
  codexReports = false;
  tab.compactView = 'compact';
  handOver(tab, codex);
  await pass(60_000, () => handOverOf(tab)?.step === STEP.working);
  await pass(10_000);
  assert.equal(handOverOf(tab)?.step, STEP.working);
  await pass(40_000, () => !handOverOf(tab));
  assert.equal(handOverOf(tab), null);
});

test('a late session report moves restart and reopen from the prior conversation to the new one', async () => {
  codexReports = false;
  tab.compactView = 'compact';
  handOver(tab, codex);
  await pass(60_000, () => handOverOf(tab)?.step === STEP.working);
  assert.equal(tab.handing, null);
  assert.equal(restartAgentSessionOf(tab)?.agentSession, SESSION);
  assert.equal(closedAgentSessionOf(tab)?.agentSession, SESSION);
  assert.equal(agentSessionOf(tab), null);
  saveNow();
  const saved = sentToHost.at(-1)?.state.tabs[0];
  assert.equal(saved.env?.TERMILLY_HANDED, undefined);
  assert.equal(saved.handed, undefined);
  tab.agent = { ...tab.agent, session: NEXT, unused: true };
  agentChanged(tab);
  await pass(35_000);
  assert.equal(restartAgentSessionOf(tab)?.agentSession, SESSION);
  tab.agent = { ...tab.agent, state: 'working', hadTurn: true, unused: false };
  agentChanged(tab);
  assert.equal(restartAgentSessionOf(tab)?.agentSession, NEXT);
  assert.equal(closedAgentSessionOf(tab)?.agentSession, NEXT);
  assert.equal(tab.handed.session, NEXT);
  saveNow();
  const resumed = sentToHost.at(-1)?.state.tabs[0];
  assert.equal(resumed.env.TERMILLY_HANDED, '1');
  assert.equal(resumed.handed.session, NEXT);
});

test('a paired computer keeps the chat while the agent changes', async () => {
  state.settings.phone = { sharePrompts: true };
  codexStarts = false;
  handOver(tab, codex);
  await pass(60_000, () => !runningAgent(tab));
  const previous = { kind: 'claude', session: SESSION, report: null, handingTo: 'codex', covered: true };
  assert.deepEqual(chatForComputers(tab), previous);
  tab.interactive = 'codex';
  assert.deepEqual(chatForComputers(tab), previous);
  tab.compact = { drawer: true };
  assert.deepEqual(chatForComputers(tab), { ...previous, covered: false });
});

test('a paired view inherits only known sessions of this chat, until it is cleared', async () => {
  await import(`${js}myprompts.js`);
  handOver(tab, codex);
  await pass(60_000, () => !handOverOf(tab));
  tab.agentSessions = [SESSION];
  tab.handed.talks.push({ agent: 'claude', session: 'unknown-session' });
  /** @param {string} session */
  function earlier(session) {
    receiveFromHost({ type: 'pc:sessions', requestId: 'pc', args: { pane: tab.id, session } });
    return sentToHost.at(-1)?.result.earlier;
  }
  assert.deepEqual(earlier(NEXT), [{ agent: 'claude', session: SESSION }]);
  assert.deepEqual(earlier(SESSION), []);
  tab.agent.session = 'after-a-clear';
  assert.deepEqual(earlier(tab.agent.session), []);
});

test('the conversation before stands over the new one, and only over that one', async () => {
  handOver(tab, codex);
  await pass(60_000, () => !handOverOf(tab));
  assert.deepEqual(tab.handed, { talks: [{ agent: 'claude', session: SESSION, folder: '/app', turns: 4 }], session: NEXT });
  earlierLines(tab, NEXT);
  await pass(STEP_MS);
  const lines = earlierLines(tab, NEXT);
  assert.deepEqual(lines.map((/** @type {any} */ l) => [l.text, l.done]), [['Add gift cards', true], ['npm test', true]]);
  assert.notEqual(lines[0].key, 'u1', 'two sessions may use the same keys');
  assert.deepEqual(earlierLines(tab, 'after-a-clear'), []);
});

test('an agent that doesn’t start gives the chat back to the first, in its conversation', async () => {
  codexStarts = false;
  handOver(tab, codex);
  await pass(PROGRAM_NEVER_MS * 2, () => !isHandingOver(tab));
  assert.equal(handOverOf(tab)?.problem, 'Codex didn’t start');
  assert.ok(typed().some(line => line === `claude --resume ${SESSION}\r`));
  assert.equal(runningAgent(tab), 'claude');
  assert.equal(tab.handed, undefined);
  assert.equal(tab.env, undefined);
});

test('called off just as the other one starts, that one is ended before the first comes back', async () => {
  codexStarts = false;
  handOver(tab, codex);
  await pass(60_000, () => typed().some(line => line.includes('codex')));
  callOff(tab);
  await pass(2000);
  assert.ok(!typed().some(line => line.includes('--resume')), 'nothing is typed while it may still show up');
  tab.interactive = 'codex';
  await pass(1000);
  assert.ok(typed().includes('\x03'));
  tab.interactive = null;
  await pass(60_000, () => !handOverOf(tab));
  assert.equal(runningAgent(tab), 'claude');
  assert.equal(shownModelName(tab, 'claude'), 'Claude');
});

test('the new agent’s empty session never takes the conversation’s place in what a restart brings back', () => {
  tab.handing = { here: 'claude', to: 'claude', talk: { agent: 'claude', session: SESSION, folder: '/app' }, handed: null, env: null };
  tab.agent = { state: 'idle', kind: 'claude', source: 'hooks', session: NEXT, unused: true };
  assert.equal(restartAgentSessionOf(tab)?.agentSession, SESSION);
  assert.equal(closedAgentSessionOf(tab)?.agentSession, SESSION);
});

test('an agent that leaves by itself gets no /exit in its shell', async () => {
  const left = typeExit(tab);
  tab.agent = null;
  tab.interactive = null;
  await pass(1000);
  await left;
  assert.deepEqual(typed(), ['\x1b']);
});

test('what was cleared stays cleared when the work goes on to a third agent', () => {
  tab.handed = { talks: [{ agent: 'codex', session: 'old', folder: null, turns: 1 }], session: 'before-the-clear' };
  keepEarlier(tab, { agent: 'claude', session: SESSION, folder: null, turns: 2 }, []);
  assert.deepEqual(tab.handed.talks.map((/** @type {any} */ t) => t.session), [SESSION]);
});

test('called off midway, the first agent comes back; called off before, it never left', async () => {
  codexStarts = false;
  handOver(tab, codex);
  await pass(60_000, () => !runningAgent(tab));
  callOff(tab);
  assert.equal(handOverOf(tab)?.step, 'back');
  await pass(60_000, () => !handOverOf(tab));
  assert.equal(runningAgent(tab), 'claude');
  sentToHost.length = 0;
  tab.agent = { state: 'working', kind: 'claude', source: 'hooks', session: SESSION, hadTurn: true };
  handOver(tab, codex);
  callOff(tab);
  await pass(5000);
  assert.equal(handOverOf(tab), null);
  assert.deepEqual(typed(), []);
});

test('the chat says where the other agent took over, in place of what it was given', () => {
  const text = briefText({ agent: 'Claude', summary: 's', turns: [], files: [], along: { typed: false, prompts: 0, files: 0, pictures: 0, running: 0 }, text: '' });
  assert.ok(isBrief(text));
  assert.equal(briefFrom(text), 'Claude');
  const lines = [{ key: 'a', kind: 'prompt', text: 'Hi' }, { key: 'b', kind: 'prompt', text }];
  const parts = withSentPrompts({ id: 'x' }, lines, lines.map(l => ({ key: l.key, html: `<p>${l.key}</p>` })), { menuOf: () => null, pick() {} }, {});
  assert.equal(parts[0].html, '<p>a</p>');
  assert.match(parts[1].html, /Handed over from Claude.*Show what it was given.*hidden><p>b<\/p>/s);
});

test('a variable is set the way each shell sets one', () => {
  assert.equal(withVariable('A', '1', 'codex', 'powershell'), '$env:A=\'1\'; codex');
  assert.equal(withVariable('A', '1', 'codex', 'cmd'), 'set "A=1" & codex');
  assert.equal(withVariable('A', '1', 'codex', 'bash'), 'A=1 codex');
  assert.equal(withVariable('A', '1', 'codex', 'custom'), 'codex');
});
