// @ts-check
// What a snippet is: a command, run at a shell's prompt, or a prompt, put in an agent's input. Each terminal is offered
// the kind it takes: an agent's, prompts; a shell's, commands. A snippet with no kind is a command, as every snippet was
// before prompts. No imports but the constants, so the tests can load it on its own.

import { SETTING_VALUES } from './constants.js';

export const SNIPPET_KIND = SETTING_VALUES.snippetKind;

/**
 * @param {{ kind?: string | null } | null | undefined} snippet
 */
export const isPrompt = snippet => snippet?.kind === SNIPPET_KIND.prompt;

/**
 * A snippet's kind, a command when it says none.
 * @param {{ kind?: string | null } | null | undefined} snippet
 */
export const kindOf = snippet => (isPrompt(snippet) ? SNIPPET_KIND.prompt : SNIPPET_KIND.command);

/**
 * Whether the values Termilly knows ({{repo}}, {{branch}}) are filled in rather than asked for. A snippet that doesn't
 * say: a prompt's are (there were none before this), a command's aren't, so an old command asking for its own {{repo}}
 * keeps asking.
 * @param {{ kind?: string | null, fill?: boolean | null } | null | undefined} snippet
 */
export const fillsKnown = snippet => snippet?.fill ?? isPrompt(snippet);

/**
 * The kind a terminal takes: prompts while an agent runs in it, commands else.
 * @param {string | null | undefined} agent the agent running there (store.js's runningAgent), if any
 */
export const kindFor = agent => (agent ? SNIPPET_KIND.prompt : SNIPPET_KIND.command);

/**
 * What a list of prompts says about the commands it leaves out, so they don't look gone; null when it leaves none out.
 * @param {string} kind the kind listed
 * @param {{ kind?: string | null }[]} snippets every snippet there is
 */
export function leftOutNote(kind, snippets) {
  const commands = kind === SNIPPET_KIND.prompt ? snippets.filter(s => !isPrompt(s)).length : 0;
  if (!commands) return null;
  return `${commands} ${commands === 1 ? 'command is' : 'commands are'} hidden: an agent’s terminal lists prompts only.`;
}

/**
 * The fields that say what a snippet is, as a repository's file and the settings keep them: null for a command, and
 * for a snippet that doesn't say whether to fill (as every snippet was), so files written before stay as they were.
 * @param {{ kind?: string | null, fill?: boolean | null }} snippet
 * @returns {{ kind: string | null, fill: boolean | null }}
 */
export const kindFields = snippet => ({
  kind: isPrompt(snippet) ? SNIPPET_KIND.prompt : null,
  fill: typeof snippet.fill === 'boolean' ? snippet.fill : null,
});
