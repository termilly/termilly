// @ts-check
// The status bar's model picker: the models the agent in a terminal can switch to, its current one ticked. Picking one
// types the agent's own command for it into the terminal (/model opus, /model gpt-6.1-sol), as the user would; the
// agent then says what it did. Only between turns: typed while the agent works, it would land in its prompt instead.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { emit, EVENTS } from './store.js';
import { showMenu, SIDE } from './popups.js';
import { usageOf } from './claudeusage.js';
import { freshCodexModels, codexStartModel } from './codexmodels.js';
import { beforeEnter } from './api.js';
import { isAgentWorking } from './agentline.js';
import { agentKind } from './agentkinds.js';
import { escapeHtml } from './ui.js';
import { AGENT_KIND } from './constants.js';
import { CLAUDE_MODELS, runsClaudeModel } from './agentmodels.js';

/** The agents' command that changes the model. */
const MODEL_COMMAND = '/model';

/**
 * The model the session runs now (its id, "claude-opus-5-5" or "gpt-6.1-sol"), as its last reply said.
 * @param {Tab} tab
 */
const currentModel = tab => usageOf(tab)?.model ?? '';

/** The model an agent's new session starts with, where it says so (Codex). @type {Readonly<Record<string, () => string | null | undefined>>} */
const START_MODEL = Object.freeze({ [AGENT_KIND.codex]: codexStartModel });
/** @param {string} kind */
export const startModelOf = kind => START_MODEL[kind]?.() ?? null;

/**
 * The model to tick: the one just picked, else the session's, else (before Codex's first reply) the one it starts with.
 * @param {Tab} tab
 * @param {string} kind
 */
const tickedModel = (tab, kind) => picked.get(tab.id)?.model ?? (currentModel(tab) || (startModelOf(kind) ?? ''));

/**
 * The model just picked in a terminal: its name, and the model its session ran then. The agent writes the new one to
 * its session's file only with its next reply, so until then the status bar shows the pick.
 * @type {Map<string, { model: string, name: string, from: string }>}
 */
const picked = new Map();

/**
 * The name of the model picked in a terminal, until its session's file names another; null once it does.
 * @param {Tab} tab
 */
export function pickedModel(tab) {
  const pick = picked.get(tab.id);
  if (pick && currentModel(tab) !== pick.from) picked.delete(tab.id);
  return picked.get(tab.id)?.name ?? null;
}

/**
 * Types a model command into the terminal, then Enter once the agent has taken it in.
 * @param {Tab} tab
 * @param {string} model
 * @param {string} name what the status bar calls it meanwhile
 */
async function typeModel(tab, model, name) {
  send(PAGE.input, { id: tab.id, data: `${MODEL_COMMAND} ${model}` });
  await beforeEnter(tab);
  send(PAGE.input, { id: tab.id, data: '\r' });
  picked.set(tab.id, { model, name, from: currentModel(tab) });
  emit(EVENTS.claudeUsage, tab);
}

/**
 * Claude Code's choices: an alias is ticked when the session runs its model (family and version) or it was just picked.
 * @param {Tab} tab
 * @param {{ disabled: boolean, title: string }} state
 * @returns {import('./popups.js').MenuEntry[]}
 */
function claudeItems(tab, state) {
  const model = tickedModel(tab, AGENT_KIND.claude);
  return CLAUDE_MODELS.map(m => ({
    label: m.label, hint: escapeHtml(m.hint), picked: runsClaudeModel(m, model), ...state,
    action: () => typeModel(tab, m.alias, m.label),
  }));
}

/**
 * Codex's choices: the models its own /model lists, from its cache.
 * @param {Tab} tab
 * @param {{ disabled: boolean, title: string }} state
 * @param {import('./codexmodels.js').CodexModel[]} models
 * @returns {import('./popups.js').MenuEntry[]}
 */
function codexItems(tab, state, models) {
  const model = tickedModel(tab, AGENT_KIND.codex);
  if (!models.length) return [{ label: 'Codex hasn’t listed its models yet', disabled: true, title: 'Run codex once, or open this again in a moment' }];
  return models.map(m => ({
    label: m.name, picked: m.slug === model, ...state, title: state.title || (m.description ?? ''),
    action: () => typeModel(tab, m.slug, m.name),
  }));
}

/**
 * Each agent's models to pick from. Codex's list is read fresh each time (it may have fetched new models), and waited for:
 * before a session's first prompt nothing else has asked for it yet.
 * @type {Readonly<Record<string, (tab: Tab) => Promise<(state: { disabled: boolean, title: string }) => import('./popups.js').MenuEntry[]>>>}
 */
const MODELS_OF = Object.freeze({
  [AGENT_KIND.claude]: async tab => state => claudeItems(tab, state),
  [AGENT_KIND.codex]: async tab => {
    const models = await freshCodexModels();
    return state => codexItems(tab, state, models);
  },
});

/** Whether an agent's model can be picked here. @param {string} kind */
export const picksModel = kind => !!MODELS_OF[kind];

/**
 * Opens the picker over the model in a terminal's status bar.
 * @param {Tab} tab
 * @param {HTMLElement} anchor
 * @param {string} kind the agent running there (AGENT_KIND)
 */
export async function openModelPicker(tab, anchor, kind) {
  const items = await MODELS_OF[kind]?.(tab);
  if (!items || !anchor.isConnected) return;
  const busy = isAgentWorking(tab);
  const state = { disabled: busy, title: busy ? `${agentKind(kind).short} is working. The model changes between turns.` : '' };
  showMenu(items(state), anchor, { side: SIDE.above });
}
