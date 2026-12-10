// Tests for what an agent terminal shows while its agent starts (js/agentstart.js): which terminals wait for an agent,
// and what the cover over them says.
// Run with: node --test tests/js/agentstart.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { startingAgent, coverTitle, coverHtml } = await import(`${js}/agentstart.js`);

const tab = (command, extra = {}) => ({ id: 't1', profile: 'pwsh', start: { command }, ...extra });

test('a terminal whose first command starts an agent waits for that agent', () => {
  assert.equal(startingAgent(tab('claude')), 'claude');
  assert.equal(startingAgent(tab('codex --model gpt-5.6-sol')), 'codex');
  assert.equal(startingAgent(tab('copilot')), 'copilot');
  assert.equal(startingAgent(tab('opencode')), 'opencode');
});

test('a terminal with no agent to start, or one already being waited for, starts as before', () => {
  assert.equal(startingAgent(tab('npm test')), null);
  assert.equal(startingAgent(tab(null)), null);
  assert.equal(startingAgent({ id: 't2', profile: 'pwsh' }), null);
  assert.equal(startingAgent(tab('claude', { resuming: { session: 'abc', kind: 'claude' } })), null);
});

test('an agent on another machine, or in a terminal with no screen of its own, shows its shell as before', () => {
  assert.equal(startingAgent(tab('claude', { remoteCwd: '/home/me' })), null);
  assert.equal(startingAgent(tab('claude', { virtual: true })), null);
});

test('the cover says whether the agent starts or resumes, by its name', () => {
  assert.equal(coverTitle({ kind: 'claude', session: null, fresh: true }), 'Starting Claude Code');
  assert.equal(coverTitle({ kind: 'codex', session: 'abc', fresh: false }), 'Resuming Codex');
});

test('the cover holds only the agent\'s badge and its title; once it\'s slow, that it is and how to see the terminal', () => {
  const html = coverHtml({ kind: 'claude', session: null, fresh: true }, false);
  assert.match(html, /data-icon="claude"/);
  assert.match(html, /Starting Claude Code/);
  assert.doesNotMatch(html, /Esc|longer than usual|<button/);
  const slow = coverHtml({ kind: 'claude', session: null, fresh: true }, true);
  assert.match(slow, /It's taking longer than usual\./);
  assert.match(slow, /<kbd>Esc<\/kbd> shows the terminal/);
  assert.doesNotMatch(slow, /<button|Show terminal/);
});
