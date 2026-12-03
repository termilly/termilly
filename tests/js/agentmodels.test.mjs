// Tests for agentmodels.js: the Claude models every picker offers (status bar, Settings › Teams) are named in full.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAUDE_MODELS, CLAUDE_DEFAULT_ALIAS, DEFAULT_MODEL_LABEL } from '../../src/Termilly.Desktop/wwwroot/js/agentmodels.js';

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
