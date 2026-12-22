// @ts-check
// The done card's Review first (research/mockups/worktrees-finish, 1B): another agent reads the branch's work, changing
// nothing, in a terminal of its own; the card comes back with its notes, and an agent picked the same way fixes them.
// What a pick reads as, which reviewer is offered first, what each agent is asked. Rules only: no page.

import { agentKind } from './agentkinds.js';
import { effortLabel } from './agentmodels.js';
import { VERDICT_ASK } from './todoplan.js';
import { GUIDE, DEFAULTS } from './guiderules.js';

/**
 * An agent picked to review or fix: its kind (AGENT_KIND), its model and effort, each empty for the agent's own, and the team
 * member it is when it was picked as one (Implement); '' when it isn't one.
 * @typedef {{ agent: string, model: string, effort: string, member?: string }} AgentPick
 */

/** What a card or row says of work a review is over with. */
export const REVIEWED = 'Reviewed';

/** Where a review is: its agent at it, done with a reply, or gone with none. */
export const REVIEW_STATE = Object.freeze({ running: 'running', reviewed: 'reviewed', stopped: 'stopped' });

/** Termilly's tool a reviewer reports with, as each agent names it (Claude Code's mcp__termilly__report_back, Copilot's termilly-report_back): another server's tool of that name isn't it. */
const REPORT_TOOL = /^(mcp__termilly__|termilly-)report_back$/;

/**
 * Whether a permission an agent asks for is for its report: the one a reviewer nobody watches gets without the user.
 * @param {string | null | undefined} tool
 */
export const asksToReport = tool => !!tool && REPORT_TOOL.test(tool);

/** Between a pick's parts. */
const DOT = ' · ';
/** The most of the agent's summary the reviewer is given. */
const MOST_SUMMARY = 2000;

/**
 * A pick in words: "Codex · gpt-5.5 · High", leaving out what's left to the agent.
 * @param {AgentPick} pick
 * @param {string} modelName what the model is called
 */
export const pickWords = (pick, modelName) =>
  [agentKind(pick.agent).name, pick.model ? modelName : '', effortLabel(pick.effort) ?? ''].filter(Boolean).join(DOT);

/**
 * The reviewer first offered: the one last picked in the repository while it's still installed; else another agent than
 * the one that did the work, for fresh eyes; else that same agent.
 * @param {AgentPick | null | undefined} last
 * @param {string} by the agent that did the work
 * @param {readonly string[]} installed the agents that can start on a prompt here
 * @returns {AgentPick}
 */
export function firstReviewer(last, by, installed) {
  if (last && installed.includes(last.agent)) return last;
  return { agent: installed.find(kind => kind !== by) ?? by, model: '', effort: '' };
}

/**
 * The reviewed card's first line.
 * @param {string} name the reviewer's short name
 * @param {{ agrees: boolean, count: number | null }} review
 */
export function notesLine(name, { agrees, count }) {
  if (agrees) return `${name} found nothing to change.`;
  return count === null ? `${name}: notes` : `${name}: ${count} note${count === 1 ? '' : 's'}`;
}

/** Typed on one line, without double quotes (PowerShell 5.1 breaks an argument at one). @param {string} text */
const oneLine = text => text.replace(/\s*\r?\n\s*/g, ' ').replaceAll('"', "'").trim();

/** What a reviewer is told whatever its guide says: Termilly reads its verdict and its report (locked in Settings › Agents › Guides). */
export const REVIEW_RULES = `Do not change, create or delete any file, and do not wait for answers.${VERDICT_ASK} When you are finished, call the termilly tool report_back with your whole reply, the verdict line last.`;

/**
 * What the reviewer is asked: the branch's work since its base, read and not changed, as its guides say (Settings ›
 * Agents › Guides), ending with its verdict.
 * @param {{ branch: string, base: string, by: string, summary: string, guides?: readonly string[] }} at by: the agent
 *   that did the work, by name
 */
export function branchReviewPrompt({ branch, base, by, summary, guides = [DEFAULTS[GUIDE.reviewer].text] }) {
  const said = oneLine(summary.slice(0, MOST_SUMMARY));
  const guided = oneLine(guides.filter(g => g.trim()).join(' '));
  return `Review the work another agent (${by}) did on the branch ${branch} in this folder: git diff ${base}...HEAD and git log ${base}..HEAD show it, git status what isn't committed.`
    + (said ? ` ${by} says: ${said}` : '')
    + (guided ? ` ${guided}` : '')
    + ` ${REVIEW_RULES}`;
}

/**
 * What the fixer is asked. The agent that did the work is told in its own terminal; another, in a new one, also where
 * the work is.
 * @param {{ kind: string, text: string }} review
 * @param {{ branch: string, base: string } | null} elsewhere null: the fixer is the agent that did the work
 */
export function fixNotesPrompt(review, elsewhere) {
  const notes = oneLine(review.text);
  const whose = elsewhere ? `the work on the branch ${elsewhere.branch} (git diff ${elsewhere.base}...HEAD)` : 'your work';
  return `${agentKind(review.kind).name} reviewed ${whose} and found: ${notes} Fix what is right in these notes; where a note is wrong, leave the code and say why. Commit when you are done.`;
}
