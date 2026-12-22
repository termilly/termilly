// @ts-check
// The words that start an agent on a prompt, for a team member or a worker (js/teamterminals.js and js/workers.js type
// them into its terminal), and what its terminal gets for what the words can't say. Each agent says it its own way.

import { AGENT_KIND, AGENT_START_VARIABLE } from './constants.js';
import { EVERYTHING as CLAUDE_EVERYTHING } from './claudecli.js';
import { CODEX_EVERYTHING } from './codexcli.js';
import { modelWords } from './agentmodelwords.js';

/** The agents' own flags. */
const FLAG = Object.freeze({
  codexSandbox: '--sandbox', readOnly: 'read-only', codexWrites: 'workspace-write', codexApproval: '--ask-for-approval',
  never: 'never', onRequest: 'on-request', plan: '--permission-mode', planMode: 'plan', editsMode: 'acceptEdits', resume: '--resume', codexResume: 'resume',
  copilotPrompt: '-i', copilotDenyWrites: '--deny-tool=write', copilotEdits: '--allow-tool=write', copilotEverything: '--allow-all', copilotResume: '--resume=',
  openCodePrompt: '--prompt', openCodeEverything: '--auto', openCodeSession: '--session',
  copilotReport: '--allow-tool=termilly(report_back)',
});

/**
 * @typedef {object} StartAsked what an agent starts with
 * @property {string} model its model; empty for its own
 * @property {string} effort its effort; empty for its own
 * @property {boolean} readOnly whether it may only read (a team's Reviewer): it never asks, as nobody watches it
 * @property {boolean} everything whether it runs every command without asking (never with readOnly)
 * @property {boolean} edits whether it edits files without asking, and asks for the rest (never with readOnly)
 * @property {boolean} reports whether it may call Termilly's report_back without asking (a worker nobody watches), where
 *   its command can say so
 * @property {string | null} resume the session it goes on with
 * @property {string} text its prompt, on one line
 */

/**
 * @typedef {object} AgentStart how one agent is started on a prompt
 * @property {(text: string) => string[]} prompt the words that give it its first prompt
 * @property {(a: StartAsked) => string[]} words its command's words
 * @property {(a: StartAsked) => Record<string, string>} variables what its terminal gets for what the words can't say
 */

const none = () => ({});
/** @param {string} text */
const asArgument = text => [text];

/** @type {Readonly<Record<string, AgentStart>>} */
const STARTS = Object.freeze({
  [AGENT_KIND.claude]: {
    prompt: asArgument,
    words: ({ model, effort, readOnly, everything, edits, resume, text }) => {
      const access = readOnly ? [FLAG.plan, FLAG.planMode] : everything ? CLAUDE_EVERYTHING : edits ? [FLAG.plan, FLAG.editsMode] : [];
      return [AGENT_KIND.claude, ...modelWords(AGENT_KIND.claude, { model, effort }), ...access, ...(resume ? [FLAG.resume, resume] : []), text];
    },
    variables: none,
  },
  // A Codex Reviewer never asks to step out of its sandbox (to run a build, say): nobody watches it, so its ask would
  // only show as the team needing you. What the sandbox refuses, it reviews without.
  [AGENT_KIND.codex]: {
    prompt: asArgument,
    words: ({ model, effort, readOnly, everything, edits, resume, text }) => {
      const access = readOnly ? [FLAG.codexSandbox, FLAG.readOnly, FLAG.codexApproval, FLAG.never] : everything ? CODEX_EVERYTHING
        : edits ? [FLAG.codexSandbox, FLAG.codexWrites, FLAG.codexApproval, FLAG.onRequest] : [];
      const flags = [...modelWords(AGENT_KIND.codex, { model, effort }), ...access];
      return resume ? [AGENT_KIND.codex, FLAG.codexResume, ...flags, resume, text] : [AGENT_KIND.codex, ...flags, text];
    },
    variables: none,
  },
  // A Copilot Reviewer is denied every write; commands it knows only read run without asking.
  [AGENT_KIND.copilot]: {
    prompt: text => [FLAG.copilotPrompt, text],
    words: ({ model, effort, readOnly, everything, edits, reports, resume, text }) => {
      const access = [...(readOnly ? [FLAG.copilotDenyWrites] : everything ? [FLAG.copilotEverything] : edits ? [FLAG.copilotEdits] : []), ...(reports ? [FLAG.copilotReport] : [])];
      return [AGENT_KIND.copilot, ...modelWords(AGENT_KIND.copilot, { model, effort }), ...access, ...(resume ? [FLAG.copilotResume + resume] : []), FLAG.copilotPrompt, text];
    },
    variables: none,
  },
  // OpenCode edits files without asking unless its own settings say otherwise, so that needs no words. Its command takes
  // no model and no read-only: the shim puts them in its config, its Reviewer in its plan agent.
  [AGENT_KIND.openCode]: {
    prompt: text => [FLAG.openCodePrompt, text],
    words: ({ readOnly, everything, resume, text }) =>
      [AGENT_KIND.openCode, ...(everything && !readOnly ? [FLAG.openCodeEverything] : []), ...(resume ? [FLAG.openCodeSession, resume] : []), FLAG.openCodePrompt, text],
    variables: ({ model, readOnly }) => ({
      ...(model ? { [AGENT_START_VARIABLE.model]: model } : {}),
      ...(readOnly ? { [AGENT_START_VARIABLE.readOnly]: AGENT_START_VARIABLE.on } : {}),
    }),
  },
});

/** The agents that can be started on a prompt: every one Termilly knows. */
export const STARTED_AGENTS = Object.freeze(Object.keys(STARTS));

/** @param {string} agent */
const startOf = agent => STARTS[agent] ?? STARTS[AGENT_KIND.claude];

/**
 * The words after its program that start an agent on a prompt, as given: To do's Implement.
 * @param {string} agent
 * @param {string} text
 */
export const promptWords = (agent, text) => startOf(agent).prompt(text);

/**
 * @typedef {{ agent: string, model: string, effort?: string, reports?: boolean, readOnly: boolean, prompt: string, resume: string | null, allowEverything?: boolean, allowEdits?: boolean }} AgentAsk
 */

/**
 * What an agent starts with. The brief is one line: PowerShell 5.1 breaks an argument at a double quote, so it has none.
 * A member of a run that allows everything runs every command without asking; read-only (the Reviewer) stays as it is.
 * @param {AgentAsk} m
 * @returns {StartAsked}
 */
const asked = ({ model, effort = '', reports = false, readOnly, prompt, resume, allowEverything = false, allowEdits = false }) => ({
  model, effort, reports, readOnly, resume, everything: allowEverything && !readOnly, edits: allowEdits && !readOnly, text: prompt.replace(/\s*\r?\n\s*/g, ' ').replaceAll('"', "'"),
});

/**
 * The words that start a member's or a worker's agent: its model, read-only for the Reviewer, its session resumed
 * when there's one, and its brief as the first prompt.
 * @param {AgentAsk} m
 */
export const agentWords = m => startOf(m.agent).words(asked(m));

/**
 * What its terminal gets for what its words can't say (OpenCode's model and read-only).
 * @param {AgentAsk} m
 * @returns {Record<string, string>}
 */
export const agentVariables = m => startOf(m.agent).variables(asked(m));
