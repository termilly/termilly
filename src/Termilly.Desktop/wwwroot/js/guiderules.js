// @ts-check
// Agent guides (research/mockups/agent-guides, A): what Termilly tells the agents it starts, beyond the tools it runs
// on. Each kind has our default, which the user may change for this computer (Settings › Agents › Guides) or for one
// repository (its .termilly/guides/<kind>.md, js/guides.js). The same text goes to Claude, Codex, Copilot and OpenCode,
// after the prompt; the user's CLAUDE.md and AGENTS.md stay as they are.

import { SETTING_VALUES } from './constants.js';

/** The guides, by kind. */
export const GUIDE = SETTING_VALUES.guideKind;

/** What each guide is called in Settings, and when it's used. @type {Record<string, { name: string, when: string }>} */
export const GUIDE_NAMES = {
  [GUIDE.every]: { name: 'Every agent', when: 'Every agent Termilly starts, before the others.' },
  [GUIDE.worktree]: { name: 'In a worktree', when: 'An agent on a branch of its own.' },
  [GUIDE.worker]: { name: 'Workers', when: 'An agent another agent started on part of its job.' },
  [GUIDE.reviewer]: { name: 'Reviewers', when: 'Review first, and a worker’s branch before its report.' },
};

/**
 * Our defaults, with the version an edit remembers and the release it came in: when a default changes, its version goes
 * up, and Settings tells a user who had edited it (Default changed).
 * @type {Record<string, { version: number, release: string, text: string }>}
 */
export const DEFAULTS = {
  [GUIDE.every]: { version: 1, release: '1.11.0', text: '' },
  [GUIDE.worktree]: { version: 1, release: '1.11.0', text: 'When you finish, say in a short message what changed.\nDon’t merge, push or open a pull request: the user picks where the work goes.' },
  [GUIDE.worker]: { version: 1, release: '1.11.0', text: 'Do only the job you were given. If something outside it needs changing, say so in your report instead of changing it.' },
  [GUIDE.reviewer]: { version: 1, release: '1.11.0', text: 'Read the files it touched. Check that it is done and done right: bugs, things left out, things broken.\nReply with your findings as a numbered list, most important first, each with its file; leave out matters of taste.' },
};

/** Our earlier defaults, by kind and version, for what changed since the user's edit. @type {Record<string, Record<number, string>>} */
export const EARLIER = {};

/** Whose a guide is, as its chip says it. */
export const GUIDE_STATE = Object.freeze({ ours: 'Default', unused: 'Not used', edited: 'Edited', changed: 'Default changed', repo: 'This repository' });

/**
 * Whose a guide is: the repository's own, the user's (made from our default as it is, or an earlier one), or ours.
 * @param {{ kind: string, edit?: GuideEdit | null, repo?: string | null }} at
 */
export function guideState({ kind, edit, repo }) {
  if (repo?.trim()) return GUIDE_STATE.repo;
  if (!edit) return DEFAULTS[kind].text ? GUIDE_STATE.ours : GUIDE_STATE.unused;
  return edit.version < DEFAULTS[kind].version ? GUIDE_STATE.changed : GUIDE_STATE.edited;
}

/**
 * The text an agent gets: the repository's own, else the user's, else ours.
 * @param {{ kind: string, edit?: GuideEdit | null, repo?: string | null }} at
 */
export const guideText = ({ kind, edit, repo }) => keysOut(repo?.trim() || (edit ? edit.text : DEFAULTS[kind].text)).trim();

/**
 * A text with no character an agent's input line takes for a key (a lone carriage return is Enter, Escape starts a
 * shortcut): a repository's guide is anyone's text. Its lines stay lines.
 * @param {string} text
 */
export const keysOut = text => text.replace(/\r\n/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');

/**
 * What Settings keeps of the user's text: nothing when it's ours (so a later default reaches them), else the text with
 * the version of ours it was made from. Emptied, it's kept: the user wants none of ours.
 * @param {string} kind
 * @param {string} text
 * @returns {GuideEdit | null}
 */
export function editOf(kind, text) {
  const ours = DEFAULTS[kind];
  return text.trim() === ours.text.trim() ? null : { text, version: ours.version };
}

/**
 * A prompt with its guides after it, a blank line apart; empty ones are left out.
 * @param {string} prompt
 * @param {readonly string[]} guides
 */
export const withGuides = (prompt, guides) => [prompt, guidesText(guides)].filter(Boolean).join('\n\n');

/** An agent's own command: a slash and its name first. */
const AGENT_COMMAND = /^\/\S/;

/**
 * Whether a prompt is one of the agent's own commands (/model opus): the agent runs it, so it stays as typed. Words
 * after it would be its arguments (Claude Code: "Model 'opusKeeprepliesshort.' not found").
 * @param {string} prompt
 */
export const isAgentCommand = prompt => AGENT_COMMAND.test(prompt);

/**
 * A prompt typed into an agent's input line, with its guides after it on the same line: a line break there would be
 * Enter to an agent that doesn't take pastes, so their own lines are joined too.
 * @param {string} prompt
 * @param {readonly string[]} guides
 */
export function typedWithGuides(prompt, guides) {
  const after = guides.map(g => g.replace(/\s*\r?\n\s*/g, ' ').trim()).filter(Boolean).join(' ');
  return after ? `${prompt} ${after}` : prompt;
}

/**
 * The guides an agent gets as it starts, as one text: each with its own lines, a blank line apart; empty for none.
 * @param {readonly string[]} guides
 */
export const guidesText = guides => guides.map(g => g.trim()).filter(Boolean).join('\n\n');

/**
 * Termilly's own part for an agent in a worktree: where it is. A branch still to be named after the first prompt
 * (js/worktreeopen.js) isn't named: that name would be wrong by the time the agent works.
 * @param {{ folder: string, branch: string, base: string | null, unnamed?: boolean }} at
 */
export const worktreeLine = ({ folder, branch, base, unnamed = false }) =>
  `You work in ${folder}, a worktree on ${unnamed ? 'a branch of its own, which Termilly names after the first prompt' : `branch ${branch}`}${base ? `, made from ${base}` : ''}.`;
