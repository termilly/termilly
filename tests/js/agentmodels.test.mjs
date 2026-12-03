// Tests for agentmodels.js: the Claude models every picker offers (status bar, Settings › Teams) are named in full.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAUDE_MODELS, CLAUDE_DEFAULT_ALIAS, DEFAULT_MODEL_LABEL, claudeModelName, runsClaudeModel, keptModelChoices } from '../../src/Termilly.Desktop/wwwroot/js/agentmodels.js';

test('each Claude model is named by its family and version, as the status bar names it', () => {
  const named = Object.fromEntries(CLAUDE_MODELS.map(m => [m.alias, m.label]));
  assert.deepEqual(named, {
    [CLAUDE_DEFAULT_ALIAS]: DEFAULT_MODEL_LABEL,
    fable: 'Fable 5.2',
    opus: 'Opus 5.5',
    sonnet: 'Sonnet 5.5',
    haiku: 'Haiku 5.5',
  });
});

test('every model but the default carries its version', () => {
  for (const m of CLAUDE_MODELS.filter(x => x.alias !== CLAUDE_DEFAULT_ALIAS)) {
    assert.match(m.label, /^[A-Z][a-z]+ \d+(\.\d+)?$/, m.alias);
    assert.ok(m.label.toLowerCase().startsWith(m.alias), m.alias);
  }
});

test('a Claude model id is named as the status bar names it', () => {
  assert.equal(claudeModelName('claude-opus-5-5'), 'Opus 5.5');
  assert.equal(claudeModelName('claude-opus-5-5[1m]'), 'Opus 5.5');
  assert.equal(claudeModelName('claude-sonnet-4-5-20250929'), 'Sonnet 4.5');
  assert.equal(claudeModelName('claude-3-5-haiku-20241022'), 'Haiku 3.5');
  assert.equal(claudeModelName('opusplan'), 'opusplan');
});

const entry = (/** @type {string} */ alias) => CLAUDE_MODELS.find(m => m.alias === alias);

test('the picker ticks an entry only for its own family and version', () => {
  assert.equal(runsClaudeModel(entry('sonnet'), 'claude-sonnet-5-5'), true);
  assert.equal(runsClaudeModel(entry('sonnet'), 'claude-sonnet-5-5[1m]'), true);
  assert.equal(runsClaudeModel(entry('sonnet'), 'claude-sonnet-4-5-20250929'), false);
  assert.equal(runsClaudeModel(entry('opus'), 'claude-sonnet-5-5'), false);
});

test('the alias just picked is ticked before the session names its model', () => {
  assert.equal(runsClaudeModel(entry('opus'), 'opus'), true);
  assert.equal(runsClaudeModel(entry('haiku'), 'opus'), false);
});

test('Default is ticked only when the session says so', () => {
  assert.equal(runsClaudeModel(entry(CLAUDE_DEFAULT_ALIAS), CLAUDE_DEFAULT_ALIAS), true);
  assert.equal(runsClaudeModel(entry(CLAUDE_DEFAULT_ALIAS), 'claude-opus-5-5'), false);
});

test('a kept model named like a listed one says its id, so two rows never read the same', () => {
  const listed = { '': 'Default', opus: 'Opus 5.5' };
  assert.deepEqual(keptModelChoices(listed, 'claude-opus-5-5', 'Opus 5.5'), { '': 'Default', opus: 'Opus 5.5', 'claude-opus-5-5': 'Opus 5.5 (claude-opus-5-5)' });
  assert.deepEqual(keptModelChoices(listed, 'claude-sonnet-4-5', 'Sonnet 4.5'), { '': 'Default', opus: 'Opus 5.5', 'claude-sonnet-4-5': 'Sonnet 4.5' });
  assert.deepEqual(keptModelChoices(listed, 'opus', 'Opus 5.5'), listed);
});
