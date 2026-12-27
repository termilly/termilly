// @ts-check
// Claude Code run with nobody watching (js/agentcli.js): its command, and what its result says.

import { PROFILE_ICON, AGENT_KIND } from './constants.js';
import { sessionId } from './agentrun.js';
import { modelWords } from './agentmodelwords.js';

/** What a read only run has. Nothing here changes a file or runs a command. */
const READ_TOOLS = 'Read,Grep,Glob,WebFetch,WebSearch';
/** Of those, the ones that would ask first: there's nobody to ask. */
const READ_TOOLS_ALLOWED = 'WebFetch,WebSearch';
/** How many of the tools a run was refused are named. */
const MAX_NAMED = 3;

/** Every run: no MCP server can act for it (one that asks the user is added by the host). */
const NO_SERVERS = '--strict-mcp-config';
/** A run that nothing goes on from keeps no session. One whose agent is asked again later (a review's findings) keeps it. */
const NO_SESSION = '--no-session-persistence';
const RESUME = '--resume';
/** With RESUME: in a copy of that session, which itself stays as it is. */
const FORK = '--fork-session';
const MAX_TURNS = '--max-turns';
/** A run nobody is asked in: what would ask is refused. One that asks gets its way of asking from the host (AskingRun.cs). */
const NOBODY_ASKS = Object.freeze(['--permission-prompts', 'none']);
/**
 * Read only leaves the user's settings out (--restricted), as their allow rules can let commands run, and gives it only tools
 * that read. Keeping it to that list is what makes it read only: refusing at a prompt wouldn't be enough.
 */
const READ_ONLY = Object.freeze(['--restricted', '--tools', READ_TOOLS, '--allowedTools', READ_TOOLS_ALLOWED]);
/** Changes are allowed: files are edited without asking, and commands run as the user's own settings say. */
const CHANGES = Object.freeze(['--permission-mode', 'acceptEdits']);
/**
 * Changes are allowed with nobody to ask: Claude Code's auto mode, as in a session, where a safety check lets safe commands
 * run and refuses risky ones. The user's settings still allow what they allow.
 */
const CHANGES_UNASKED = Object.freeze(['--permission-mode', 'auto']);
/**
 * Everything is allowed: where nobody can be asked (on a server), To do's Allow all in Silent runs is on, and a team
 * run's members while it allows everything (js/teamagentwords.js).
 */
export const EVERYTHING =Object.freeze(['--permission-mode', 'bypassPermissions']);
/**
 * A review of another agent's work: the tools that read, and git's commands that only show (what changed is in git diff).
 * Anything else it tries is refused, as nobody is asked.
 */
const REVIEW = Object.freeze(['--restricted', '--tools', `${READ_TOOLS},Bash`, '--allowedTools',
  `${READ_TOOLS_ALLOWED},Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(git show:*)`]);

/**
 * The words that let it read a folder outside the one it works in (a task's attached files) without asking. They follow the
 * prompt: the option takes all the words up to the next one.
 * @param {string} folder
 */
const readsToo = folder => ['--add-dir', folder];

/**
 * A prompt as a shell can pass it on. Windows PowerShell 5.1 breaks a program's argument at a double quote inside it, and
 * cmd runs each line by itself, as a shell at its prompt would.
 * @param {string} prompt
 * @param {string} [shell] a profile's icon
 * @param {boolean} [typed] it's typed at a prompt
 */
export function promptFor(prompt, shell, typed) {
  const text = prompt.trim();
  const oneLine = shell === PROFILE_ICON.cmd || typed ? text.replace(/\s*\r?\n\s*/g, ' ') : text;
  return shell === PROFILE_ICON.powerShell ? oneLine.replaceAll('"', "'") : oneLine;
}

/**
 * Claude Code's words for a prompt.
 * @param {import('./agentrun.js').AgentRun} run
 */
function claudeWords({ prompt, fed, shell, changes, all, json, ask, review, keep, session, fork, reads, model, effort, turns }) {
  const allowed = review ? REVIEW : !changes ? READ_ONLY : all ? EVERYTHING : ask ? CHANGES : CHANGES_UNASKED;
  const kept = fork ? [RESUME, fork, FORK, NO_SESSION] : session ? [RESUME, session] : keep ? [] : [NO_SESSION];
  return [AGENT_KIND.claude, '--print', ...(fed ? [] : [promptFor(prompt, shell, !json)]), ...(reads ? readsToo(reads) : []),
    ...(json ? ['--output-format', 'json'] : []), ...modelWords(AGENT_KIND.claude, { model, effort }), ...(turns ? [MAX_TURNS, String(turns)] : []), ...allowed, NO_SERVERS, ...kept, ...(ask ? [] : NOBODY_ASKS)];
}

/**
 * A word for what a run was refused.
 * @param {{ tool_name?: string }[]} denied
 */
function wanted(denied) {
  const names = [...new Set(denied.map(d => d.tool_name ?? 'a tool'))];
  return `Refused ${names.slice(0, MAX_NAMED).join(', ')}${names.length > MAX_NAMED ? ` and ${names.length - MAX_NAMED} more` : ''}.`;
}

/**
 * What its run says: its reply, whether it failed, and why. Null for anything else: a shell that couldn't find it, or an
 * older one on a server.
 * @param {string} output as text
 * @returns {import('./agentrun.js').AgentResult | null}
 */
function readClaude(output) {
  const start = output.lastIndexOf('{"');
  const whole = output.indexOf('{"');
  for (const at of [whole, start]) {
    if (at < 0) continue;
    try {
      const result = JSON.parse(output.slice(at).trim());
      if (result?.type !== 'result') continue;
      const denied = Array.isArray(result.permission_denials) ? result.permission_denials : [];
      const errors = Array.isArray(result.errors) ? result.errors.join(' ') : '';
      const why = denied.length ? wanted(denied) : result.is_error ? errors || String(result.subtype ?? 'It ended with an error.') : '';
      return {
        reply: String(result.result ?? ''), failed: !!result.is_error || denied.length > 0, errored: !!result.is_error, why,
        costUsd: typeof result.total_cost_usd === 'number' ? result.total_cost_usd : null, session: sessionId(result.session_id),
        turns: typeof result.num_turns === 'number' ? result.num_turns : 1,
      };
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
    }
  }
  return null;
}

/** @type {import('./agentrun.js').UnattendedAgent} */
export const claudeCli = Object.freeze({ words: claudeWords, readsToo, read: readClaude, forks: true });
