// @ts-check
// The models each coding agent can run, for every picker that offers them: the status bar's model picker and a team
// member's model in Settings. Claude Code's are the ones it lists for the account, asked for as Termilly starts
// (js/claudemodels.js); Codex's are its own list (js/codexmodels.js).

import { AGENT_KIND } from './constants.js';

/** What a picker calls an agent's own default model. */
export const DEFAULT_MODEL_LABEL = 'Default';
/** Claude Code's alias for the model the account's plan recommends. */
export const CLAUDE_DEFAULT_ALIAS = 'default';

/** Claude Code's effort levels (/effort), least first: the host keeps the same list (Shared/EffortLevels.cs). */
export const CLAUDE_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);

/**
 * A model Claude Code offers: the value --model takes (an alias such as opus, or a full id), named as the status bar
 * names it, with Claude Code's line on it and the effort levels it takes.
 * @typedef {{ alias: string, label: string, hint?: string, model?: string, efforts: readonly string[] }} ClaudeModelEntry model: the id it runs now
 */
/**
 * The host's ClaudeModel (ClaudeModels.cs), as Claude Code listed it.
 * @typedef {{ value: string, model: string, name: string, description?: string | null, older: boolean, efforts: string[] }} ListedModel
 */

/**
 * Claude Code's models above "older models": "default", the one the account's plan recommends, and its aliases, each
 * the newest of its family. Only "default" before Claude Code was first asked; filled in place (setClaudeModels).
 * @type {ClaudeModelEntry[]}
 */
export const CLAUDE_MODELS = [Object.freeze({ alias: CLAUDE_DEFAULT_ALIAS, label: DEFAULT_MODEL_LABEL, efforts: CLAUDE_EFFORTS })];
/** Default as it is before Claude Code says more of it, and when an answer leaves it out. */
const PLAIN_DEFAULT = CLAUDE_MODELS[0];
/** Its older models, by the full ids /model takes; newest first, as Claude Code lists them. @type {ClaudeModelEntry[]} */
export const CLAUDE_OLDER_MODELS = [];

/**
 * Takes the models Claude Code listed for the account, in its order. "default" keeps its own name, with the model it
 * runs now as its hint. None (Claude Code wasn't asked yet) leaves the lists as they are.
 * @param {readonly ListedModel[]} listed
 */
export function setClaudeModels(listed) {
  if (!listed.length) return;
  /** @param {ListedModel} m @returns {ClaudeModelEntry} */
  const entry = m => (m.value === CLAUDE_DEFAULT_ALIAS
    ? { alias: m.value, label: DEFAULT_MODEL_LABEL, hint: m.description ?? '', model: m.model, efforts: m.efforts }
    : { alias: m.value, label: m.name, hint: m.description ?? '', model: m.model, efforts: m.efforts });
  const top = listed.filter(m => !m.older).map(entry);
  if (!top.some(m => m.alias === CLAUDE_DEFAULT_ALIAS)) top.unshift(PLAIN_DEFAULT);
  CLAUDE_MODELS.splice(0, CLAUDE_MODELS.length, ...top);
  CLAUDE_OLDER_MODELS.splice(0, CLAUDE_OLDER_MODELS.length, ...listed.filter(m => m.older).map(entry));
}

/**
 * The effort levels a Claude model takes: as Claude Code listed them, else all of them.
 * @param {string | null | undefined} model an alias or the model id a session runs; '' for default
 */
export function claudeEffortsOf(model) {
  const id = (model || CLAUDE_DEFAULT_ALIAS).replace(/\[.*\]$/, '');
  const all = [...CLAUDE_MODELS, ...CLAUDE_OLDER_MODELS];
  // By its alias, else by the model a session runs; Default runs one of the others, which says it for itself.
  return (all.find(m => m.alias === id) ?? all.find(m => m.alias !== CLAUDE_DEFAULT_ALIAS && m.model === id))?.efforts ?? CLAUDE_EFFORTS;
}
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
 * @param {{ alias: string, label: string, model?: string }} entry
 * @param {string} model the session's model id, or the alias just picked
 */
export function runsClaudeModel(entry, model) {
  const id = model.toLowerCase();
  if (id === entry.alias) return true;
  if (entry.alias === CLAUDE_DEFAULT_ALIAS) return id.includes(entry.alias);
  return id.replace(/\[.*\]$/, '') === entry.model || claudeModelName(id) === entry.label;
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
