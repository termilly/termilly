// @ts-check
// The models each coding agent can run, for every picker that offers them: the status bar's model picker and a team
// member's model in Settings. Claude Code's are its aliases; Codex's are its own list (js/codexmodels.js).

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
