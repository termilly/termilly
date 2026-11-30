// @ts-check
// The models each coding agent can run, for every picker that offers them: the status bar's model picker and a team
// member's model in the Teams window. Claude Code's are its aliases; Codex's are its own list (js/codexmodels.js).

/** What a picker calls an agent's own default model. */
export const DEFAULT_MODEL_LABEL = 'Default';
/** Claude Code's alias for the model the account's plan recommends. */
export const CLAUDE_DEFAULT_ALIAS = 'default';

/**
 * Claude Code's model aliases: each is the newest model of its family (claude --model fable). "default" is the one
 * the account's plan recommends.
 */
export const CLAUDE_MODELS = Object.freeze([
  { alias: CLAUDE_DEFAULT_ALIAS, label: DEFAULT_MODEL_LABEL, hint: 'The one your plan recommends' },
  { alias: 'fable', label: 'Fable', hint: 'Newest Fable' },
  { alias: 'opus', label: 'Opus', hint: 'Newest Opus' },
  { alias: 'sonnet', label: 'Sonnet', hint: 'Newest Sonnet' },
  { alias: 'haiku', label: 'Haiku', hint: 'Newest Haiku, the fastest' },
]);
