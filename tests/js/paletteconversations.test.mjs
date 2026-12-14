// Tests for search's past conversations (src/Termilly.Desktop/wwwroot/js/paletteconversations.js): what the narrowing
// words ask the host, how a row and its words are marked, and the switch for Termilly's own sessions.
// Run with: node --test tests/js/paletteconversations.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { conversationQuery, markWords, searchedWords, conversationRowHtml, resumeCommand, showOwnConversations } =
  await import(`${js}/paletteconversations.js`);

test('plain words are searched as they are, narrowing words become filters', () => {
  const q = conversationQuery('Login page agent:codex in:termilly branch:fix since:2w', 50);
  assert.deepEqual({ text: q.text, agent: q.agent, in: q.in, branch: q.branch, sinceDays: q.sinceDays, who: q.who, limit: q.limit },
    { text: 'Login page', agent: 'codex', in: 'termilly', branch: 'fix', sinceDays: 14, who: null, limit: 50 });
  assert.equal(conversationQuery('since:3', 1).sinceDays, 3);
  assert.equal(conversationQuery('since:soon', 1).sinceDays, null);
});

test('an agent can be named by the start of its id or short name', () => {
  assert.equal(conversationQuery('agent:cl', 1).agent, 'claude');
  assert.equal(conversationQuery('agent:open', 1).agent, 'opencode');
  assert.equal(conversationQuery('agent:Copilot', 1).agent, 'copilot');
});

test('me: and said: pick whose words, alone or with a word after them', () => {
  assert.deepEqual([conversationQuery('me:login', 1).who, conversationQuery('me:login', 1).text], ['you', 'login']);
  assert.deepEqual([conversationQuery('said: build', 1).who, conversationQuery('said: build', 1).text], ['agent', 'build']);
  assert.deepEqual(searchedWords('Me:Login agent:codex fails'), ['login', 'fails']);
});

test('the switch asks for Termilly\'s own sessions too', () => {
  assert.equal(conversationQuery('x', 1).background, false);
  showOwnConversations(true);
  assert.equal(conversationQuery('x', 1).background, true);
  showOwnConversations(false);
});

test('every searched word is marked, and the text escaped', () => {
  assert.equal(markWords('a <b> Login fails', ['login', 'fail']), 'a &lt;b&gt; <mark>Login</mark> <mark>fail</mark>s');
  assert.equal(markWords('1+1 (x)', ['1+1']), '<mark>1+1</mark> (x)');
  assert.equal(markWords('plain', []), 'plain');
});

test('a row shows its title, the turn with the words, when and where, and resumes by the agent\'s own command', () => {
  const r = {
    kind: 'conversations', matches: 1,
    info: { agent: 'codex', session: '01a2b3c4-d5', title: 'Fix <login>', folder: 'D:\\work\\app', branch: 'main', model: null, startedAt: 1, lastAt: Date.now(), background: true, prompts: 2 },
    snippets: [{ who: 'you', text: 'why does login fail', turn: 0 }],
  };
  const html = conversationRowHtml(r, 'login');
  assert.match(html, /Fix &lt;<mark>login<\/mark>&gt;/);
  assert.match(html, /You: why does <mark>login<\/mark> fail/);
  assert.match(html, /Termilly · app/);
  assert.equal(resumeCommand(r), 'codex resume 01a2b3c4-d5');
});

test('a session id with anything but letters, digits, - and _ is never resumed or copied', () => {
  const r = { kind: 'conversations', matches: 0, snippets: [],
    info: { agent: 'claude', session: 'abcdefgh; rm -rf ~', title: 't', folder: null, branch: null, model: null, startedAt: null, lastAt: null, background: false, prompts: 1 } };
  assert.equal(resumeCommand(r), '');
});
