// Tests for Claude Code's "Switch model?" (src/Termilly.Desktop/wwwroot/js/modelswitchask.js): since 2.1.339 a /model
// in a conversation asks before it switches (the history is read again). The status bar's picker already has the
// user's pick, so it answers Yes itself and the Chat never shows the terminal for it. The screen as 2.1.339 draws it.
// Run with: node --test tests/js/modelswitchask.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { switchConfirmKey } = await import(`${js}/modelswitchask.js`);
const { readMenu } = await import(`${js}/compactcard.js`);

const RULE = '─'.repeat(60);
const ASK = (pointer = '>') => [
  '> Reply with the single word: hi', '', '● hi', '', '✻ Baked for 1s · done 6:15 PM', '', '> /model opus', '', RULE,
  '  Switch model?', '  Your next response will be slower and use more tokens', '',
  '  This conversation is cached for the current model.', '  Switching to Opus 5.5 means the full history gets', '  re-read.', '',
  `  ${pointer} 1. Yes, switch to Opus 5.5`, '    2. No, go back', '', '  Enter to confirm · Esc to cancel',
];

test('the question Claude Code asks before it switches is answered Yes, by its number', () => {
  for (const pointer of ['>', '❯']) {
    const menu = readMenu(ASK(pointer));
    assert.ok(menu, pointer);
    assert.equal(switchConfirmKey(menu), '1', pointer);
  }
});

test('with the pointer moved to No, Yes is still its number', () => {
  const rows = ASK().map(row => row.replace('> 1. Yes', '  1. Yes').replace('  2. No', '> 2. No'));
  assert.equal(switchConfirmKey(readMenu(rows)), '1');
});

test("another list of the agent's own is left alone", () => {
  const picker = ['> /model', '', RULE, '  Select model', '', '  > 1. Default (recommended)', '    2. Opus', '    3. Sonnet', '', '  Enter to confirm · Esc to cancel'];
  assert.equal(switchConfirmKey(readMenu(picker)), null);
  const other = [RULE, '  Delete the branch?', '', '  > 1. Yes, switch to it and delete', '    2. No', ''];
  assert.equal(switchConfirmKey(readMenu(other)), null);
  assert.equal(switchConfirmKey(null), null);
});
