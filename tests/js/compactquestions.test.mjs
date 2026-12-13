// Tests for agent questions (notify_user) in the asking agent's Chat (js/compactquestions.js): a card for each one waiting,
// answered there as in the notification center; one line once answered and for an update, until the chat moves on.
// Run with: node --test tests/js/compactquestions.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state } = await import(`${js}/store.js`);
const { callApi } = await import(`${js}/api.js`);
const { questionById, clearQuestions } = await import(`${js}/questions.js`);
const { QUESTION_LIMIT } = await import(`${js}/constants.js`);
const { questionsHtml, waitingIn, answerFromChat, questionKey } = await import(`${js}/compactquestions.js`);

const TAB = 'chat-tab';
const OTHER = 'other-tab';
let n = 0;
/** An agent in TAB (or another) asks; the call's promise is what it hears back. */
const ask = (args, from = TAB) => {
  const id = `t${++n}`;
  const heard = callApi('notify', { id, from, ...args });
  return { id: `q:${id}`, heard };
};
const OPTIONS = { ui: 'options', title: 'Put it on the test server now?', details: 'It replaces yesterday’s build.', choices: [{ label: 'Now', recommended: true }, { label: 'Tonight' }] };

beforeEach(() => {
  clearQuestions(null);
  state.tabs.set(TAB, /** @type {any} */ ({ id: TAB, tags: [] }));
  state.tabs.set(OTHER, /** @type {any} */ ({ id: OTHER, tags: [] }));
});

test('a waiting question is a card in its own agent\'s Chat only', () => {
  const q = ask(OPTIONS);
  const html = questionsHtml(state.tabs.get(TAB), 'Claude', 0);
  assert.match(html, new RegExp(`class="cv-card cq-card" data-menu="${q.id}" data-ask="${q.id}"`));
  assert.match(html, /Put it on the test server now\?/);
  assert.match(html, /It replaces yesterday’s build\./);
  assert.match(html, /<kbd>1<\/kbd>Now<small>Recommended<\/small>/);
  assert.match(html, /<kbd>2<\/kbd>Tonight/);
  assert.match(html, /Notification center/);
  assert.match(html, /Also in the notification center\. Answer in either place\./);
  assert.equal(questionsHtml(state.tabs.get(OTHER), 'Claude', 0), '');
  assert.equal(waitingIn(state.tabs.get(TAB)), true);
  assert.equal(waitingIn(state.tabs.get(OTHER)), false);
});

test('approve has Approve and Deny; ask has its suggestions and a box for words', () => {
  ask({ ui: 'approve', title: 'Delete the old builds?' });
  ask({ ui: 'ask', title: 'What should the note say?', suggestions: ['Faster start'] });
  const html = questionsHtml(state.tabs.get(TAB), 'Claude', 0);
  assert.match(html, /<kbd>1<\/kbd>Approve/);
  assert.match(html, /<kbd>2<\/kbd>Deny/);
  assert.match(html, /<kbd>1<\/kbd>Faster start/);
  assert.match(html, /<kbd>2<\/kbd><input class="cv-typed-input"/);
});

test('a choice picked in the Chat answers the agent, and the card turns into one line', async () => {
  const q = ask(OPTIONS);
  answerFromChat(q.id, { pick: 'Tonight' });
  assert.deepEqual(await q.heard, { answer: 'Tonight' });
  const html = questionsHtml(state.tabs.get(TAB), 'Claude', 0);
  assert.doesNotMatch(html, /cq-card/);
  assert.match(html, /Claude asked: Put it on the test server now\?/);
  assert.match(html, /You: Tonight/);
});

test('approve, deny and words answer as the notification center does', async () => {
  const yes = ask({ ui: 'approve', title: 'Delete?' });
  answerFromChat(yes.id, { approved: true });
  assert.deepEqual(await yes.heard, { approved: true });
  const words = ask({ ui: 'ask', title: 'Say what?' });
  answerFromChat(words.id, { words: '  Faster start ' });
  assert.deepEqual(await words.heard, { answer: 'Faster start' });
});

test('an empty answer, or one already given elsewhere, changes nothing', () => {
  const q = ask({ ui: 'ask', title: 'Say what?' });
  answerFromChat(q.id, { words: '   ' });
  assert.equal(questionById(q.id)?.status, 'waiting');
  clearQuestions([q.id]);
  assert.doesNotThrow(() => answerFromChat(q.id, { words: 'late' }));
});

test('an update is one line with its button; done lines go once the chat moves on', () => {
  ask({ ui: 'info', title: 'The build is up', button: { label: 'Open it', url: 'https://example.com' } });
  const asked = questionById(`q:t${n}`);
  const html = questionsHtml(state.tabs.get(TAB), 'Claude', 0);
  assert.match(html, /class="cq-line cq-info"/);
  assert.match(html, /The build is up/);
  assert.match(html, /data-ask-link="https:\/\/example\.com">Open it</);
  assert.equal(questionsHtml(state.tabs.get(TAB), 'Claude', /** @type {any} */ (asked).at + 1), '');
});

test('a digit pressed from the prompt box picks that choice, or goes to the box for words', () => {
  const picked = [];
  const focused = [];
  const button = (key, value) => ({ dataset: { askKey: key, askPick: value }, click: () => picked.push(value) });
  const input = { focus: () => focused.push('box') };
  const card = {
    querySelectorAll: () => [button('1', 'Now'), button('2', 'Tonight')],
    querySelector: s => (s.includes('"3"') ? input : null),
  };
  const view = { querySelector: () => card };
  const key = k => ({ key: k, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {} });
  assert.equal(questionKey(/** @type {any} */ (view), /** @type {any} */ (key('2'))), true);
  assert.deepEqual(picked, ['Tonight']);
  assert.equal(questionKey(/** @type {any} */ (view), /** @type {any} */ (key('3'))), true);
  assert.deepEqual(focused, ['box']);
  assert.equal(questionKey(/** @type {any} */ (view), /** @type {any} */ (key('x'))), false);
  assert.equal(questionKey(/** @type {any} */ ({ querySelector: () => null }), /** @type {any} */ (key('1'))), false);
});

test('an answer shows as a line even when the chat moved on while the question waited', async () => {
  const q = ask(OPTIONS);
  // Asked a while ago.
  const asked = (/** @type {any} */ (questionById(q.id)).at -= 60_000);
  answerFromChat(q.id, { pick: 'Now' });
  await q.heard;
  // A line came after it was asked, before it was answered.
  assert.match(questionsHtml(state.tabs.get(TAB), 'Claude', asked + 1), /You: Now/);
});

test('the box for words takes no more than an answer may hold', () => {
  ask({ ui: 'ask', title: 'Say what?' });
  assert.match(questionsHtml(state.tabs.get(TAB), 'Claude', 0), new RegExp(`maxlength="${QUESTION_LIMIT.maxAnswer}"`));
});
