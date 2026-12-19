// Tests for search's Recently closed Agents (src/Termilly.Desktop/wwwroot/js/closedchats.js, palette.js): each row says
// what the agent's conversation was about, the preview shows it from the beginning, and the search looks in what was said.
// Run with: node --test tests/js/closedchats.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
/** @type {(text: string) => void} */
let hear = () => {};
/** @type {any} */ (globalThis.window).external.receiveMessage = (/** @type {any} */ fn) => { hear = fn; };
/** The page's own key listeners (Esc closes the window wherever the focus is). @type {Array<(e: any) => void>} */
const pageKeys = [];
/** @type {any} */ (globalThis.window).addEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { if (type === 'keydown') pageKeys.push(fn); };
const { HOST, PAGE } = await import(`${js}/protocol.js`);
const { state } = await import(`${js}/store.js`);
const { openPalette, closePalette, isPaletteOpen, PALETTE_VIEW } = await import(`${js}/palette.js`);

const PASTE = 'session-paste', LOGIN = 'session-login', GONE = 'session-gone', SERVER = 'session-server';
const entry = (/** @type {string} */ id, /** @type {number} */ closedAt, /** @type {object} */ more) =>
  ({ id, name: id, profile: 'pwsh', wsName: 'work', closedAt, lines: ['PS D:\\>'], agentKind: 'claude', ...more });
const ENTRIES = [
  entry('paste', 9, { agentSession: PASTE }), entry('login', 8, { agentSession: LOGIN, agentKind: 'codex' }),
  entry('gone', 7, { agentSession: GONE }), entry('server', 6, { agentSession: SERVER, profile: 'box' }),
  entry('nothing-to-resume', 5, {}),
];
const known = (/** @type {string} */ agent, /** @type {string} */ session, /** @type {string} */ lastPrompt, /** @type {object} */ more = {}) => ({
  info: { agent, session, title: `about ${session}`, folder: null, branch: null, model: null, startedAt: 1, lastAt: 2, background: false, prompts: 14 },
  lastPrompt, turns: 30, found: false, snippets: [], ...more });

const text = (/** @type {string} */ id) => globalThis.document.getElementById(id)?.innerHTML ?? '';
const settle = () => new Promise(resolve => setImmediate(resolve));
/** Answers the page's newest message of a type. @param {string} type @param {string} answer @param {object} fields */
async function reply(type, answer, fields) {
  const m = sentToHost.filter(s => s.type === type).pop();
  assert.ok(m, `${type} was asked`);
  hear(JSON.stringify({ type: answer, requestId: m.requestId, ...fields }));
  await settle();
  return m;
}
const rows = () => text('pal-results').split('role="option"').slice(1);
/** The preview's conversation box (the page stub hands out the same one each time). @returns {any} */
const chatBox = () => /** @type {any} */ (globalThis.document.getElementById('pal-preview')).querySelector('.pv-chat');
/** @param {string} query @param {{ filter?: string, entries?: object[] }} [options] */
function open(query, { filter = PALETTE_VIEW.closedAgents, entries = ENTRIES } = {}) {
  closePalette();
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell' }, { id: 'box', name: 'box', source: 'ssh' }, { id: 'agent', name: 'Claude Code', startCommand: 'claude' }]);
  openPalette({ filter, query });
  hear(JSON.stringify({ type: HOST.history, entries }));
}

test('a row says the agent, its last prompt and how many there were, never how many lines were kept', async () => {
  open('');
  assert.doesNotMatch(text('pal-results'), /lines kept|nothing-to-resume/);
  const asked = await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, {
    found: [known('claude', PASTE, 'fix the <paste> hang'), known('codex', LOGIN, 'login')], ready: true });
  assert.deepEqual(asked.sessions, [{ agent: 'claude', session: PASTE }, { agent: 'codex', session: LOGIN }, { agent: 'claude', session: GONE }], 'a server\'s is not here to read');
  assert.match(rows()[0], /Claude Code · fix the &lt;paste&gt; hang · 14 prompts/);
  assert.match(rows()[1], /Codex · login · 14 prompts/);
  assert.match(rows()[2], /Claude Code · conversation not found on this computer/);
  assert.match(rows()[3], /Claude Code · conversation is on the server/);
  assert.equal(rows().length, 4);
});

test('the preview shows the conversation from its beginning', async () => {
  open('');
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, { found: [known('claude', PASTE, 'fix it')], ready: true });
  const asked = await reply(PAGE.conversationsRead, HOST.conversationsTurns, { turns: [{ who: 'you', text: 'fix it', at: 1 }, { who: 'agent', text: 'All fixed', at: 2 }], from: 0, total: 30 });
  assert.deepEqual([asked.session, asked.from], [PASTE, 0]);
  assert.equal(chatBox().scrollTop, 0, 'at its top');
  assert.match(text('pal-preview'), /All fixed/);
  assert.match(text('pal-preview'), /14 prompts/);
  assert.match(text('pal-preview'), /Reopen/);
});

test('the search finds what was said, and the preview starts at it', async () => {
  open('clipboard');
  assert.doesNotMatch(text('pal-results'), /Nothing matches/, 'not before the host answered');
  const asked = await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, {
    found: [known('claude', PASTE, 'x'), known('codex', LOGIN, 'y', { found: true, snippets: [{ who: 'you', text: 'the clipboard hangs', turn: 9 }] })], ready: true });
  assert.equal(asked.text, 'clipboard');
  assert.equal(rows().length, 1);
  assert.match(rows()[0], /You: the <mark>clipboard<\/mark> hangs/);
  assert.equal(sentToHost.filter(s => s.type === PAGE.conversationsRead).pop().from, 7);
});

test('the selected agent stays selected when its saved output turns out to match too', async () => {
  open('clipboard');
  const clip = { found: true, snippets: [{ who: 'you', text: 'clipboard', turn: 0 }] };
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, { found: [known('claude', PASTE, 'x', clip), known('codex', LOGIN, 'y', clip)], ready: true });
  globalThis.document.getElementById('pal-input')?.dispatch('keydown', { key: 'ArrowDown' });
  // The output arrives with the list: only the row selected before, now with matching lines, and one new above it.
  hear(JSON.stringify({ type: HOST.history, entries: [entry('new', 20, { agentSession: 'session-new', lines: ['clipboard'] }),
    ...ENTRIES.map(e => (e.id === 'login' ? { ...e, lines: ['clipboard'] } : e))] }));
  const html = text('pal-results');
  const sel = html.slice(html.indexOf('class="res sel"'));
  assert.match(sel.slice(0, sel.indexOf('role="option"') + 900), /res-title">login</);
  globalThis.document.getElementById('pal-input')?.dispatch('keydown', { key: 'ArrowUp' });
  globalThis.document.getElementById('pal-input')?.dispatch('keydown', { key: 'ArrowUp' });
});

test('a preview asked for before the conversation changed doesn\'t replace the newer one', async () => {
  open('');
  const answer = { found: [known('claude', PASTE, 'fix it')], ready: true };
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, answer);
  const older = sentToHost.filter(s => s.type === PAGE.conversationsRead).pop();
  hear(JSON.stringify({ type: HOST.conversationsChanged }));
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, answer);
  const newer = await reply(PAGE.conversationsRead, HOST.conversationsTurns, { turns: [{ who: 'agent', text: 'new turn', at: 2 }], from: 18, total: 30 });
  assert.notEqual(newer.requestId, older.requestId);
  hear(JSON.stringify({ type: HOST.conversationsTurns, requestId: older.requestId, turns: [{ who: 'agent', text: 'old turn', at: 1 }], from: 18, total: 30 }));
  await settle();
  assert.match(text('pal-preview'), /new turn/);
});

test('transcripts read again are asked for again, while the window is open', async () => {
  open('');
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, { found: [], ready: false });
  assert.doesNotMatch(text('pal-results'), /not found/, 'not said before they were looked at');
  const count = () => sentToHost.filter(s => s.type === PAGE.conversationsClosed).length;
  const before = count();
  hear(JSON.stringify({ type: HOST.conversationsChanged }));
  assert.equal(count(), before + 1);
  closePalette();
  hear(JSON.stringify({ type: HOST.conversationsChanged }));
  assert.equal(count(), before + 1);
});

test('going back to a conversation keeps where it was scrolled to, until the window closes', async () => {
  open('');
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, { found: [known('claude', PASTE, 'fix it'), known('codex', LOGIN, 'login')], ready: true });
  await reply(PAGE.conversationsRead, HOST.conversationsTurns, { turns: [{ who: 'agent', text: 'paste turn', at: 1 }], from: 0, total: 30 });
  const input = globalThis.document.getElementById('pal-input');
  chatBox().scrollTop = 240;
  chatBox().dispatch('scroll');
  input?.dispatch('keydown', { key: 'ArrowDown' });
  await reply(PAGE.conversationsRead, HOST.conversationsTurns, { turns: [{ who: 'agent', text: 'login turn', at: 1 }], from: 0, total: 30 });
  assert.match(text('pal-preview'), /login turn/);
  assert.equal(chatBox().scrollTop, 0, 'another conversation starts at its top');
  input?.dispatch('keydown', { key: 'ArrowUp' });
  assert.match(text('pal-preview'), /paste turn/);
  assert.equal(chatBox().scrollTop, 240, 'back where it was');
  open('');
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, { found: [known('claude', PASTE, 'fix it')], ready: true });
  await reply(PAGE.conversationsRead, HOST.conversationsTurns, { turns: [{ who: 'agent', text: 'paste turn', at: 1 }], from: 0, total: 30 });
  assert.equal(chatBox().scrollTop, 0, 'opened again, it starts at its top');
});

/** What Recently closed lists: an agent's blank screen, one with nothing to resume, a shell, and output kept of an agent on a server. */
const CLOSED = [
  entry('paste', 9, { agentSession: PASTE, lines: [''] }), entry('never-asked', 8, { agentKind: undefined, profile: 'agent', lines: [''] }),
  entry('shell', 7, { agentKind: undefined, lines: ['PS D:\\> dir', 'a.txt'] }), entry('server', 6, { agentSession: SERVER, profile: 'box', lines: ['$ ls', 'b.txt'] }),
];
const found = { found: [known('claude', PASTE, 'fix it')], ready: true };

for (const filter of [PALETTE_VIEW.closed, PALETTE_VIEW.all]) {
  test(`an agent shows its conversation in the ${filter} view, and a shell its output`, async () => {
    open('', { filter, entries: CLOSED });
    await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, found);
    const closed = rows().slice(-CLOSED.length);
    assert.match(closed[0], /Claude Code · fix it · 14 prompts/);
    assert.match(closed[1], /conversation not kept/);
    assert.match(closed[2], /2 lines kept/);
    assert.match(closed[3], /2 lines kept/, 'output kept is not hidden by a conversation that can\'t be read here');
  });
}

test('Recently closed finds an agent by what was said; All leaves that to its past conversations', async () => {
  open('clipboard', { filter: PALETTE_VIEW.closed, entries: CLOSED });
  assert.equal((await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, {
    found: [known('claude', PASTE, 'x', { found: true, snippets: [{ who: 'you', text: 'the clipboard hangs', turn: 9 }] })], ready: true })).text, 'clipboard');
  assert.match(rows()[0], /You: the <mark>clipboard/);
  open('clipboard', { filter: PALETTE_VIEW.all, entries: CLOSED });
  assert.equal(sentToHost.filter(s => s.type === PAGE.conversationsClosed).pop().text, '');
});

test('a shell picked before the conversations are searched stays picked when an agent comes in above it', async () => {
  open('dir', { filter: PALETTE_VIEW.closed, entries: CLOSED });
  assert.match(rows()[0], /class="res-title">shell</);
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, {
    found: [known('claude', PASTE, 'x', { found: true, snippets: [{ who: 'you', text: 'the dir', turn: 9 }] })], ready: true });
  assert.match(text('pal-results'), /res-title">paste</);
  assert.match(text('pal-preview'), /pv-title">.*?shell /s);
});

/** A row as an event's target. @param {number} index */
const rowAt = index => ({ closest: () => ({ dataset: { index: String(index) } }) });

test('a click shows a row in the preview and hovering doesn\'t; a double-click opens it', async () => {
  open('', { filter: PALETTE_VIEW.closed, entries: CLOSED });
  // An agent's preview is drawn once its conversation is read (palette.js renderPreview).
  await reply(PAGE.conversationsClosed, HOST.conversationsOfclosed, found);
  const list = globalThis.document.getElementById('pal-results');
  const title = () => /pv-title">.*?(paste|never-asked|shell|server) /s.exec(text('pal-preview'))?.[1];
  list.dispatch('click', { target: rowAt(0) });
  assert.equal(title(), 'paste');
  list.dispatch('mousemove', { target: rowAt(2) });
  assert.equal(title(), 'paste');
  list.dispatch('click', { target: rowAt(2) });
  assert.equal(title(), 'shell');
  assert.equal(isPaletteOpen(), true);
});

test('Esc closes it wherever the focus is, and never reaches a terminal; a dialog over it keeps its own', () => {
  open('');
  let stopped = 0;
  const esc = (/** @type {any} */ target) => pageKeys.forEach(fn => fn({ key: 'Escape', target, preventDefault: () => {}, stopPropagation: () => { stopped++; } }));
  esc({ closest: () => ({ id: 'some-dialog' }) });
  assert.deepEqual([isPaletteOpen(), stopped], [true, 0]);
  const all = globalThis.document.querySelectorAll;
  /** @type {any} */ (globalThis.document).querySelectorAll = (/** @type {string} */ sel) => (sel.includes('.dialog') ? [{}] : []);
  esc({ closest: () => null });
  assert.deepEqual([isPaletteOpen(), stopped], [true, 0], 'a dialog is open, its text clicked');
  globalThis.document.querySelectorAll = all;
  esc({ closest: () => null });
  assert.deepEqual([isPaletteOpen(), stopped], [false, 1]);
  esc({ closest: () => null });
  assert.equal(stopped, 1, 'closed, it leaves Esc alone');
});
