// @ts-check
// The words that start a team member's agent (js/teamterminals.js types them into its terminal).

import { TEAM_AGENT } from './constants.js';
import { EVERYTHING as CLAUDE_EVERYTHING } from './claudecli.js';
import { CODEX_EVERYTHING } from './codexcli.js';

/** The agents' own flags a member starts with. */
const FLAG = Object.freeze({
  claudeModel: '--model', codexModel: '-m', codexSandbox: '--sandbox', readOnly: 'read-only', codexApproval: '--ask-for-approval',
  never: 'never', plan: '--permission-mode', planMode: 'plan', resume: '--resume', codexResume: 'resume',
});

/**
 * The words that start a member's agent: its model, read-only for the Reviewer, its session resumed when there's one,
 * and its brief as the first prompt (one line: PowerShell 5.1 breaks an argument at a double quote, so it has none).
 * A Codex Reviewer never asks to step out of its sandbox (to run a build, say): nobody watches it, so its ask would
 * only show as the team needing you. What the sandbox refuses, it reviews without.
 * A member of a run that allows everything runs every command without asking; read-only (the Reviewer) stays as it is.
 * @param {{ agent: string, model: string, readOnly: boolean, prompt: string, resume: string | null, allowEverything?: boolean }} m
 */
export function agentWords({ agent, model, readOnly, prompt, resume, allowEverything = false }) {
  const text = prompt.replace(/\s*\r?\n\s*/g, ' ').replaceAll('"', "'");
  const everything = allowEverything && !readOnly;
  if (agent === TEAM_AGENT.codex) {
    const access = readOnly ? [FLAG.codexSandbox, FLAG.readOnly, FLAG.codexApproval, FLAG.never] : everything ? CODEX_EVERYTHING : [];
    const flags = [...(model ? [FLAG.codexModel, model] : []), ...access];
    return resume ? [TEAM_AGENT.codex, FLAG.codexResume, ...flags, resume, text] : [TEAM_AGENT.codex, ...flags, text];
  }
  const access = readOnly ? [FLAG.plan, FLAG.planMode] : everything ? CLAUDE_EVERYTHING : [];
  return [TEAM_AGENT.claude, ...(model ? [FLAG.claudeModel, model] : []), ...access, ...(resume ? [FLAG.resume, resume] : []), text];
}
