// @ts-check
// A team member's pickers in Settings › Teams (js/teamformview.js, js/memberformview.js).

import { escapeHtml } from './ui.js';
import { TEAM_AGENT, TEAM_ROLE, TEAM_STARTS } from './constants.js';
import { CLAUDE_MODELS, CLAUDE_DEFAULT_ALIAS, DEFAULT_MODEL_LABEL, claudeModelName, keptModelChoices } from './agentmodels.js';
import { codexModels } from './codexmodels.js';

/** When each role starts by default, when it's added. @type {Readonly<Record<string, string>>} */
export const DEFAULT_STARTS = Object.freeze({
  [TEAM_ROLE.orchestrator]: TEAM_STARTS.everyRun, [TEAM_ROLE.builder]: TEAM_STARTS.perTask,
  [TEAM_ROLE.reviewer]: TEAM_STARTS.perCommit, [TEAM_ROLE.designer]: TEAM_STARTS.designTasks,
});
/** How a start is said in its picker. */
export const STARTS_WORD = Object.freeze({
  [TEAM_STARTS.everyRun]: 'Every run', [TEAM_STARTS.perTask]: 'One per task', [TEAM_STARTS.perCommit]: 'Each commit, read-only', [TEAM_STARTS.designTasks]: 'Design tasks only',
});
/** A dropdown's options, the picked one selected; values escaped too, so a saved one comes back as it was. */
export const optionsHtml = (/** @type {Record<string, string>} */ options, /** @type {string} */ picked) => Object.entries(options).map(([v, w]) => `<option value="${escapeHtml(v)}"${v === picked ? ' selected' : ''}>${escapeHtml(w)}</option>`).join('');
/** @param {Record<string, string>} options @param {string} picked @param {string} cls @param {string} [label] what a screen reader calls it */
export const select = (options, picked, cls, label = cls) => `<select class="field ${cls}" aria-label="${escapeHtml(label)}">${optionsHtml(options, picked)}</select>`;

/**
 * The models a member's agent can run, by the value saved (none for the agent's default), with the one it has kept
 * even when the agent doesn't list it (so opening a team never changes it).
 * @param {import('./teamstate.js').TeamMemberSpec} m
 * @returns {Record<string, string>}
 */
export function modelChoices(m) {
  const listed = MODEL_LISTS[m.agent]?.() ?? [];
  const choices = Object.fromEntries([['', DEFAULT_MODEL_LABEL], ...listed]);
  return keptModelChoices(choices, m.model, (MODEL_NAMES[m.agent] ?? (id => id))(m.model));
}

/** The models each agent lists, as [value saved, name]; one without a list offers its default and what it has kept. */
/** @type {Readonly<Record<string, () => string[][]>>} */
const MODEL_LISTS = Object.freeze({
  [TEAM_AGENT.claude]: () => CLAUDE_MODELS.filter(x => x.alias !== CLAUDE_DEFAULT_ALIAS).map(x => [x.alias, x.label]),
  [TEAM_AGENT.codex]: () => codexModels().map(x => [x.slug, x.name]),
});

/** A kept model's name, as the status bar names it ("claude-sonnet-4-5-20250929" → "Sonnet 4.5"); the id stays the value saved. */
/** @type {Readonly<Record<string, (id: string) => string>>} */
const MODEL_NAMES = Object.freeze({ [TEAM_AGENT.claude]: claudeModelName });
