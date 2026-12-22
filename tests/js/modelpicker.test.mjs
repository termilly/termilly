// Tests for the status bar's model picker (src/Termilly.Desktop/wwwroot/js/modelpicker.js): Claude Code's models by
// name only under who makes them, its older models folded until asked for or running.
// Run with: node --test tests/js/modelpicker.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

await import('./fixtures/claudemodels.mjs');
const { claudeModelItems, codexModelCommand, copilotModelItems, picksModel, OLDER_MODELS } = await import('../../src/Termilly.Desktop/wwwroot/js/modelpicker.js');
const { CLAUDE_MODELS, CLAUDE_OLDER_MODELS } = await import('../../src/Termilly.Desktop/wwwroot/js/agentmodels.js');
const STATE = { disabled: false, title: '' };
const nothing = () => {};

test('the newest models come first, by name only, with no heading over them, the running one ticked; the older ones folded', () => {
  const items = claudeModelItems('claude-opus-5-5', STATE, false, nothing, nothing);
  const models = items.slice(0, CLAUDE_MODELS.length);
  assert.deepEqual(models.map(i => i.label), CLAUDE_MODELS.map(m => m.label));
  assert.ok(models.every(i => !i.hint && !i.heading));
  assert.deepEqual(models.filter(i => i.picked).map(i => i.label), ['Opus 5.5']);
  assert.equal(items.length, CLAUDE_MODELS.length + 1);
  assert.equal(items.at(-1)?.label, OLDER_MODELS);
  assert.ok(items.at(-1)?.action);
});

test('unfolded, or with an older model running, the older models show under their heading', () => {
  for (const [model, older] of [['claude-opus-5-5', true], ['claude-opus-4-8', false]]) {
    const items = claudeModelItems(model, STATE, older, nothing, nothing);
    const at = items.findIndex(i => i.label === OLDER_MODELS);
    assert.equal(items[at].heading, true);
    assert.deepEqual(items.slice(at + 1).map(i => i.label), CLAUDE_OLDER_MODELS.map(m => m.label));
  }
  const ticked = claudeModelItems('claude-opus-4-8', STATE, false, nothing, nothing).filter(i => i.picked);
  assert.deepEqual(ticked.map(i => i.label), ['Opus 4.8']);
});

test('picking a model passes its alias or id; unfolding asks for the older ones', () => {
  /** @type {string[]} */
  const picks = [];
  let unfolded = 0;
  const items = claudeModelItems('', STATE, false, alias => picks.push(alias), () => unfolded++);
  items.find(i => i.label === 'Fable 5.2')?.action?.();
  items.find(i => i.label === OLDER_MODELS)?.action?.();
  claudeModelItems('', STATE, true, alias => picks.push(alias), nothing).find(i => i.label === 'Opus 4.8')?.action?.();
  assert.deepEqual(picks, ['fable', 'claude-opus-4-8']);
  assert.equal(unfolded, 1);
});

test('Codex is switched with its effort where the new model takes it, else at the model\u2019s own', () => {
  const model = { slug: 'gpt-6-luna', name: 'GPT-6-Luna', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' };
  assert.deepEqual(codexModelCommand(model, 'high'), { options: ' --reasoning=high', effort: 'high' });
  assert.deepEqual(codexModelCommand(model, 'ultra'), { options: '', effort: 'medium' });
  assert.deepEqual(codexModelCommand(model, null), { options: '', effort: 'medium' });
  assert.deepEqual(codexModelCommand({ slug: 'x', name: 'X' }, 'high'), { options: '', effort: null });
});

test('Copilot offers Auto, then its account\'s models, the running one ticked; picking passes what /model takes', () => {
  const picks = [];
  const items = copilotModelItems('mai-code-2-flash', STATE, ['mai-code-2-flash', 'gpt-5.5'], model => picks.push(model));
  assert.deepEqual(items.map(i => [i.label, i.picked]), [['Auto', false], ['mai-code-2-flash', true], ['gpt-5.5', false]]);
  items[0].action();
  items[2].action();
  assert.deepEqual(picks, ['auto', 'gpt-5.5']);
  assert.deepEqual(copilotModelItems('auto', STATE, ['mai-code-2-flash'], nothing).map(i => i.picked), [true, false]);
});

test('Claude Code, Codex and Copilot have a picker; OpenCode picks in its own screen', () => {
  assert.deepEqual(['claude', 'codex', 'copilot', 'opencode'].map(picksModel), [true, true, true, false]);
});
