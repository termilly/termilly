// The Quick bar Appearance picker's Chat style tab (js/themepickerchat.js): the Chat view's styles and the templates'
// colors, there only while the terminal in use runs an agent that has a Chat view.
// Run with: node --test tests/js/themepickerchat.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { CHAT_TAB, chatTabFor } = await import(`${js}/themepickerchat.js`);
const { tabsFor, tabToShow } = await import(`${js}/themepickertab.js`);
const { AGENT_KIND, SETTING_VALUES } = await import(`${js}/constants.js`);

/** @param {string | null} kind */
const terminal = kind => /** @type {any} */ ({ id: 't1', agent: kind ? { kind, source: 'hooks', state: 'idle', at: 0 } : null });

test('it is there in an agent\'s terminal only', () => {
  assert.equal(chatTabFor(terminal(AGENT_KIND.claude)), true);
  assert.equal(chatTabFor(terminal(AGENT_KIND.codex)), true);
  assert.equal(chatTabFor(terminal(null)), false);
  assert.equal(chatTabFor(null), false);
});

test('it has every chat style and the templates\' colors', () => {
  assert.equal(CHAT_TAB.label, 'Chat style');
  for (const style of SETTING_VALUES.agentStyle.all) assert.ok(CHAT_TAB.html.includes(`data-value="${style}"`), style);
  assert.ok(CHAT_TAB.html.includes('data-setting="agents.viewStyle"'));
  assert.ok(CHAT_TAB.html.includes('data-setting="agents.chatColors"'));
});

test('a tab that is not there now gives way to the first one, and is back with its terminal', () => {
  let there = true;
  const first = /** @type {any} */ ({ id: 'layout' });
  const chat = /** @type {any} */ ({ id: 'chat', available: () => there });
  assert.deepEqual(tabsFor([first, chat]), [first, chat]);
  assert.equal(tabToShow([first, chat], chat), chat);
  there = false;
  assert.deepEqual(tabsFor([first, chat]), [first]);
  assert.equal(tabToShow([first, chat], chat), first);
});
