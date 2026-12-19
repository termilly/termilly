// Tests for the setting commands' turns (src/Termilly.Desktop/wwwroot/js/settingturns.js): /model and /effort, typed by
// the model picker, are left out of the Chat view with what the agent said to them.
// Run with: node --test tests/js/settingturns.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { withoutSettingTurns, isSettingCommand } = await import('../../src/Termilly.Desktop/wwwroot/js/settingturns.js');

test('a /model or /effort turn is left out, the prompt and its reply; the turns around it stay', () => {
  const lines = [
    { kind: 'prompt', text: 'fix the test' }, { kind: 'reply', text: 'Fixed.' },
    { kind: 'prompt', text: '/model' }, { kind: 'reply', text: 'Set model to Opus 5.5' },
    { kind: 'prompt', text: '/effort' }, { kind: 'reply', text: 'Set effort level to high' },
    { kind: 'prompt', text: 'and the docs' }, { kind: 'reply', text: 'Done.' },
  ];
  assert.deepEqual(withoutSettingTurns(lines).map(l => l.text), ['fix the test', 'Fixed.', 'and the docs', 'Done.']);
});

test('only the commands themselves count, with or without what follows them', () => {
  assert.ok(isSettingCommand('/model'));
  assert.ok(isSettingCommand('/model gpt-6-luna --reasoning=high'));
  assert.ok(isSettingCommand(' /effort high'));
  assert.ok(!isSettingCommand('/models'));
  assert.ok(!isSettingCommand('what does /model do?'));
});
