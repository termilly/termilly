// @ts-check
// How each agent's command says its model and effort, for one started in a terminal (js/teamagentwords.js) and one run with
// nobody watching (js/agentcli.js) alike.

import { AGENT_KIND } from './constants.js';

/** @typedef {{ model?: string, effort?: string }} ModelPick each empty or left out for the agent's own */

/**
 * The words for a model and an effort, each left out when it's the agent's own.
 * @param {string} model
 * @param {(model: string) => string[]} say
 */
const when = (model, say) => (model ? say(model) : []);

/** @type {Readonly<Record<string, (pick: { model: string, effort: string }) => string[]>>} */
const WORDS = Object.freeze({
  [AGENT_KIND.claude]: ({ model, effort }) => [...when(model, m => ['--model', m]), ...when(effort, e => ['--effort', e])],
  [AGENT_KIND.codex]: ({ model, effort }) => [...when(model, m => ['-m', m]), ...when(effort, e => ['-c', `model_reasoning_effort=${e}`])],
  [AGENT_KIND.copilot]: ({ model, effort }) => [...when(model, m => ['--model', m]), ...when(effort, e => ['--reasoning-effort', e])],
  [AGENT_KIND.openCode]: ({ model }) => when(model, m => ['--model', m]),
});

/**
 * An agent's words for a model and an effort; none for its own.
 * @param {string} agent
 * @param {ModelPick} pick
 */
export const modelWords = (agent, { model = '', effort = '' }) => WORDS[agent]?.({ model, effort }) ?? [];
