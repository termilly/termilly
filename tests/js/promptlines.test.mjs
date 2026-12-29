// Tests for prompts in a few words (src/Termilly.Desktop/wwwroot/js/promptlines.js).
// Run with: node --test tests/js/promptlines.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { HOST, PAGE } = await import(`${js}/protocol.js`);
const { shortLine } = await import(`${js}/promptlines.js`);

const asked = () => sentToHost.filter(m => m.type === PAGE.promptlinesAsk);
const settle = () => new Promise(resolve => setImmediate(resolve));
let drawn = 0;
on(EVENTS.sidebar, () => drawn++);
/** @param {(string | null)[]} lines @param {boolean} [done] */
const answer = (lines, done = true) => hear(JSON.stringify({ type: HOST.promptlinesFound, request: asked().at(-1)?.request, lines, done }));

beforeEach(() => {
  sentToHost.length = 0;
  drawn = 0;
  state.settings.agents = { ...state.settings.agents, nameByTask: true };
});

test('its own words show at once, then the agent’s, asked for once', async () => {
  const text = '[Image #3] let\'s mockup html so I can toggle each horizontal line\nmore of it';
  assert.equal(shortLine(text, 'claude'), 'Mockup html so I can toggle each horizontal line');
  shortLine(text, 'claude');
  await settle();
  assert.deepEqual(asked().map(({ agent, prompts }) => ({ agent, prompts })), [{ agent: 'claude', prompts: ['let\'s mockup html so I can toggle each horizontal line'] }]);
  answer(['Toggle each line']);
  assert.equal(drawn, 1);
  assert.equal(shortLine(text, 'claude'), 'Toggle each line');
  await settle();
  assert.equal(asked().length, 1);
});

test('a short prompt, one of an agent that isn’t asked, and any with the setting off stay their own words', async () => {
  assert.equal(shortLine('Implement A', 'claude'), 'Implement A');
  assert.equal(shortLine('[Image #1]', 'claude'), 'A picture');
  assert.equal(shortLine('please', 'claude'), 'Please');
  shortLine('a long prompt of an agent on a server somewhere', null);
  shortLine('a long prompt of an agent that names nothing here', 'opencode');
  state.settings.agents.nameByTask = false;
  shortLine('a long prompt with the setting turned off now', 'claude');
  await settle();
  assert.equal(asked().length, 0);
  state.settings.agents.nameByTask = true;
  shortLine('a long prompt with the setting turned off now', 'claude');
  await settle();
  assert.equal(asked().length, 1, 'turned on again, it is asked for');
  answer([null]);
});

test('turned off while some wait for their turn, those are asked for once it is on again', async () => {
  const texts = Array.from({ length: 22 }, (_, i) => `waiting ${i} while the setting is switched off`);
  const draw = () => { for (const text of texts) shortLine(text, 'claude'); };
  draw();
  await settle();
  state.settings.agents.nameByTask = false;
  answer([]);
  assert.equal(asked().length, 1);
  state.settings.agents.nameByTask = true;
  draw();
  await settle();
  assert.deepEqual(asked().map(m => m.prompts.length), [20, 2]);
  answer([]);
});

test('many are asked for one question after the other, and one that got no line isn’t asked for again', async () => {
  const texts = Array.from({ length: 25 }, (_, i) => `number ${i} of the many long prompts in here`);
  for (const text of texts) shortLine(text, 'codex');
  await settle();
  assert.deepEqual(asked().map(m => m.prompts.length), [20]);
  answer(['First of many'], false);
  assert.equal(shortLine(texts[0], 'codex'), 'First of many');
  assert.equal(asked().length, 1, 'the agent still works on the rest');
  answer(['First of many', null]);
  assert.deepEqual(asked().map(m => m.prompts.length), [20, 5]);
  answer([]);
  for (const text of texts) shortLine(text, 'codex');
  await settle();
  assert.equal(asked().length, 2);
});
