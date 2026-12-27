// @ts-check
// What every agent's unattended runs share: what a run is, what its result says, and what an agent brings to both
// (claudecli.js, codexcli.js; js/agentcli.js picks the agent's).

/**
 * @typedef {{ reply: string, failed: boolean, errored: boolean, why: string, costUsd: number | null, session: string | null, turns: number }} AgentResult
 *   failed: it ended with an error or was refused a tool; errored: only the first. session: the session it ran in, to go on from
 *   where it was kept (agentCommand's keep). turns: how many times its model answered, as far as its output says.
 */

/**
 * @typedef {{ prompt: string, fed: boolean, shell?: string, changes: boolean, all: boolean, json: boolean, ask: boolean, review: boolean,
 *   keep: boolean, session: string | null, fork?: string | null, reads: string | null, model: string, effort: string, turns: number | null }} AgentRun a run as agentCommand's options say it. fed: the
 *   prompt comes as the run's input, not in the command; session: the one it goes on from, checked (sessionId); fork: the one it is asked in a copy of, which isn't kept (an agent that
 *   forks); model and effort: empty for its own; turns: the most it may take, for an agent that can be told
 * @typedef {{ words: (run: AgentRun) => string[], readsToo: (folder: string) => string[], read: (output: string) => AgentResult | null, forks?: boolean }} UnattendedAgent
 *   words: the command for a run; readsToo: the words that let it read a folder besides its own; read: what its output says;
 *   forks: it can be asked in a copy of a session
 */

/**
 * A session's id as a command line may carry it, or null: what an agent's result said is letters, digits and dashes.
 * @param {string | null | undefined} id
 */
export const sessionId = id => (typeof id === 'string' && /^[\w-]{1,80}$/.test(id) ? id : null);
