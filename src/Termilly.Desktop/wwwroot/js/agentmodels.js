// @ts-check
// The models each coding agent can run, for every picker that offers them: the status bar's model picker and a team
// member's model in Settings. Claude Code's are its aliases, its older models and its effort levels; Codex's are its own
// list (js/codexmodels.js).

import { AGENT_KIND } from './constants.js';

/** What a picker calls an agent's own default model. */
export const DEFAULT_MODEL_LABEL = 'Default';
/** Claude Code's alias for the model the account's plan recommends. */
export const CLAUDE_DEFAULT_ALIAS = 'default';

/**
 * Claude Code's model aliases: each is the newest model of its family (claude --model fable), named in full by the
 * model it runs now, as the status bar names a session's model. "default" is the one the account's plan recommends.
 * When a family gets a new model, its label here moves with it.
 */
export const CLAUDE_MODELS = Object.freeze([
  { alias: CLAUDE_DEFAULT_ALIAS, label: DEFAULT_MODEL_LABEL, hint: 'The one your plan recommends' },
  { alias: 'fable', label: 'Fable 5.2', hint: 'Newest Fable' },
  { alias: 'opus', label: 'Opus 5.5', hint: 'Newest Opus' },
  { alias: 'sonnet', label: 'Sonnet 5.5', hint: 'Newest Sonnet' },
  { alias: 'haiku', label: 'Haiku 5.5', hint: 'Newest Haiku, the fastest' },
]);

/**
 * Older Claude models, by the full ids Claude Code's /model takes (it refuses some older ones, such as claude-sonnet-4-5,
 * so those aren't here). Named as the status bar names them; by family, newest first.
 */
export const CLAUDE_OLDER_MODELS = Object.freeze([
  ['claude-fable-5-1', 'Fable 5.1'], ['claude-fable-5', 'Fable 5'],
  ['claude-opus-5', 'Opus 5'], ['claude-opus-4-8', 'Opus 4.8'], ['claude-opus-4-7', 'Opus 4.7'], ['claude-opus-4-6', 'Opus 4.6'],
  ['claude-opus-4-5', 'Opus 4.5'],
  ['claude-sonnet-5', 'Sonnet 5'], ['claude-sonnet-4-6', 'Sonnet 4.6'],
  ['claude-haiku-4-5', 'Haiku 4.5'],
].map(([alias, label]) => Object.freeze({ alias, label })));

/** Claude Code's effort levels (/effort), least first: the host keeps the same list (Shared/EffortLevels.cs). */
export const CLAUDE_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
/** What the picker and the status bar call each level: Claude Code's, and the others Codex has. */
const EFFORT_LABELS = Object.freeze({
  none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra', persistent: 'Persistent',
});

/**
 * An effort level by its name ("xhigh" → "Extra high"), or null for one neither agent has.
 * @param {string | null | undefined} level
 */
export const effortLabel = level => (level && Object.hasOwn(EFFORT_LABELS, level) ? EFFORT_LABELS[/** @type {keyof typeof EFFORT_LABELS} */ (level)] : null);

/**
 * A Claude model id by the name the status bar gives it: "claude-opus-5-5" → "Opus 5.5", "claude-sonnet-4-5-20250929"
 * → "Sonnet 4.5", "claude-3-5-haiku-20241022" → "Haiku 3.5". Anything that isn't a Claude model id comes back as it was.
 * @param {string} model
 */
export function claudeModelName(model) {
  if (!model.startsWith(AGENT_KIND.claude)) return model;
  const parts = model.replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/\[.*\]$/, '').split('-');
  const family = parts.find(p => /^[a-z]+$/i.test(p));
  const version = parts.filter(p => /^\d{1,2}$/.test(p)).join('.');
  return family ? `${family[0].toUpperCase()}${family.slice(1)}${version ? ` ${version}` : ''}` : model;
}

/**
 * Whether a Claude session runs this picker entry: the alias just picked, or a model of the same family and version
 * (a session on Sonnet 4.5 isn't on the Sonnet 5.5 entry). "default" is ticked only when the session says so.
 * @param {{ alias: string, label: string }} entry
 * @param {string} model the session's model id, or the alias just picked
 */
export function runsClaudeModel(entry, model) {
  const id = model.toLowerCase();
  if (id === entry.alias) return true;
  if (entry.alias === CLAUDE_DEFAULT_ALIAS) return id.includes(entry.alias);
  return claudeModelName(id) === entry.label;
}

/**
 * A picker's choices with the model a member has kept added when the agent doesn't list it (so opening a team never
 * changes it). Named like a listed one ("claude-opus-5-5" and "opus" are both Opus 5.5), it says its id too: picking
 * the other row would switch a pinned model to one that moves.
 * @param {Record<string, string>} choices by the value saved
 * @param {string} model the kept value, '' for none
 * @param {string} name how it reads
 * @returns {Record<string, string>}
 */
export function keptModelChoices(choices, model, name) {
  if (!model || model in choices) return choices;
  return { ...choices, [model]: Object.values(choices).includes(name) ? `${name} (${model})` : name };
}
