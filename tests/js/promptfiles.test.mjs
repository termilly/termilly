// @ts-check
// Tests for the files a chat's prompts name (js/promptfiles.js).
// Run with: node --test tests/js/promptfiles.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

/** The files there are, and what the page asked about. */
const real = new Map();
/** @type {string[]} */
let asked = [];
/** @type {(message: string) => void} */
let answer = () => {};
/** @type {any} */ (globalThis.window).external = {
  receiveMessage: (/** @type {(message: string) => void} */ fn) => { answer = fn; },
  sendMessage: (/** @type {string} */ json) => {
    const m = JSON.parse(json);
    if (m.type !== 'changes:resolve') return;
    asked.push(m.text);
    const path = real.get(`${m.cwd}|${m.text}`) ?? null;
    answer(JSON.stringify({ type: 'changes:resolved', requestId: m.requestId, path, line: null, error: null, folder: m.text === 'src/cart' }));
  },
};

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { promptFiles, filesVersion } = await import(`${js}promptfiles.js`);

/** @type {any} */ let tab;
let id = 0;
let drawn = 0;
const files = (/** @type {string} */ text, more = {}, newest = true) => promptFiles(tab, { key: 'k', kind: 'prompt', text, at: 1, ...more }, newest, () => { drawn++; }).map((/** @type {any} */ f) => f.path);
/** Asked for, and then as found. @param {string} text */
const found = async (text, more = {}, newest = true) => {
  files(text, more, newest);
  await new Promise(resolve => setImmediate(resolve));
  return files(text, more, newest);
};

beforeEach(() => {
  real.clear();
  for (const [text, path] of Object.entries({ 'src/total.ts': 'D:\\shop\\src\\total.ts', 'notes.md': 'D:\\shop\\notes.md', 'src/cart': 'D:\\shop\\src\\cart' })) real.set(`D:\\shop|${text}`, path);
  asked = [];
  drawn = 0;
  tab = { id: `t${++id}`, wsId: 'w', cwd: 'D:\\shop' };
  state.settings.changes = { ...state.settings.changes, enabled: true, links: true };
});

test('paths and bare names are found, folders and names of nothing are not', async () => {
  assert.deepEqual(await found('Fix src/total.ts, see @notes.md and src/cart, not gone.md or Node.js'), ['D:\\shop\\src\\total.ts', 'D:\\shop\\notes.md']);
  assert.equal(drawn, 1);
});

test('a name in a web address is not asked about, nor is a part of a path', async () => {
  await found('See https://example.com/notes.md and src/gone/notes.md');
  assert.ok(!asked.includes('notes.md'), asked.join());
});

test('a prompt is asked about once, and its files stay the same ones when the agent goes to another folder', async () => {
  const version = filesVersion(tab);
  await found('notes.md');
  assert.notEqual(filesVersion(tab), version);
  const before = asked.length;
  real.set('D:\\other|notes.md', 'D:\\other\\notes.md');
  tab.cwd = 'D:\\other';
  assert.deepEqual([files('notes.md'), asked.length], [['D:\\shop\\notes.md'], before]);
});

test('one that named nothing is asked about again from another folder', async () => {
  assert.deepEqual(await found('later.md'), []);
  real.set('D:\\other|later.md', 'D:\\other\\later.md');
  tab.cwd = 'D:\\other';
  assert.deepEqual(await found('later.md'), ['D:\\other\\later.md']);
});

test('nothing is asked for a paired computer, or with links in the chat off', async () => {
  tab.virtual = {};
  assert.deepEqual(await found('notes.md'), []);
  delete tab.virtual;
  state.settings.changes.links = false;
  assert.deepEqual(await found('notes.md'), []);
  assert.equal(asked.length, 0);
});

test('the same words sent again from another folder name that folder\'s file', async () => {
  real.set('D:\\other|notes.md', 'D:\\other\\notes.md');
  assert.deepEqual(await found('notes.md'), ['D:\\shop\\notes.md']);
  tab.cwd = 'D:\\other';
  assert.deepEqual(await found('notes.md', { at: 2 }), ['D:\\other\\notes.md']);
  assert.deepEqual(files('notes.md', { key: 'earlier:s:k' }), ['D:\\shop\\notes.md'], 'handed over, a prompt keeps its files');
});

test('a file the agent makes is found once the next prompt is sent, beside those found before', async () => {
  assert.deepEqual(await found('Turn notes.md into made.md'), ['D:\\shop\\notes.md']);
  real.set('D:\\shop|made.md', 'D:\\shop\\made.md');
  const now = Date.now;
  Date.now = () => now() + 60 * 60 * 1000; // what the host said is asked again after a while (js/changes.js)
  try { assert.deepEqual(await found('Turn notes.md into made.md', {}, false), ['D:\\shop\\notes.md', 'D:\\shop\\made.md']); } finally { Date.now = now; }
});

test('a name inside a path that was found is not looked for by itself', async () => {
  real.set('D:\\shop|D:\\My shots\\cart final.png', 'D:\\My shots\\cart final.png');
  real.set('D:\\shop|final.png', 'D:\\shop\\final.png');
  assert.deepEqual(await found('Like "D:\\My shots\\cart final.png"'), ['D:\\My shots\\cart final.png']);
});
