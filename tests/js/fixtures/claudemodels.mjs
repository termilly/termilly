// @ts-check
// Claude Code's models as it lists them for an account (Features/ClaudeModels.cs), for tests of the pickers: what the
// app has once Claude Code has answered. Loading this fills the pickers' lists.
import { setClaudeModels } from '../../../src/Termilly.Desktop/wwwroot/js/agentmodels.js';

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const model = (/** @type {string} */ value, /** @type {string} */ id, /** @type {string} */ name, older = false, efforts = EFFORTS) =>
  ({ value, model: id, name, description: `About ${name}`, older, efforts });

export const LISTED = [
  model('default', 'claude-opus-5-5', 'Default (recommended)'),
  model('fable', 'claude-fable-5-2', 'Fable 5.2'),
  model('opus', 'claude-opus-5-5', 'Opus 5.5'),
  model('sonnet', 'claude-sonnet-5-5', 'Sonnet 5.5'),
  model('haiku', 'claude-haiku-5-5', 'Haiku 5.5'),
  model('claude-fable-5-1', 'claude-fable-5-1', 'Fable 5.1', true),
  model('claude-opus-5', 'claude-opus-5', 'Opus 5', true),
  model('claude-opus-4-8', 'claude-opus-4-8', 'Opus 4.8', true),
  model('claude-opus-4-6', 'claude-opus-4-6', 'Opus 4.6', true, ['low', 'medium', 'high', 'max']),
  model('claude-sonnet-5', 'claude-sonnet-5', 'Sonnet 5', true),
  model('claude-haiku-4-5', 'claude-haiku-4-5', 'Haiku 4.5', true, []),
];

setClaudeModels(LISTED);
