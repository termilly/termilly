// @ts-check
// One agent picker for each place an agent is picked to start later (the done card's reviewer and fixer,
// research/mockups/worktrees-finish 1B): the agents installed here, each with its models, and under them the effort
// slider of the model picked, with that model's own stops (as the status bar's model picker has them). Agents whose
// effort can't be given at the start (OpenCode) have no slider.

import { installedAgents } from './store.js';
import { showMenu, SIDE } from './popups.js';
import { agentKind } from './agentkinds.js';
import { AGENT_KIND } from './constants.js';
import { STARTED_AGENTS } from './teamagentwords.js';
import { CLAUDE_MODELS, CLAUDE_OLDER_MODELS, CLAUDE_EFFORTS, DEFAULT_MODEL_LABEL } from './agentmodels.js';
import { freshCodexModels, codexModels } from './codexmodels.js';
import { freshCopilotModels } from './copilotmodels.js';
import { effortSliderHtml, wireEffortSlider, effortFooterBox, EFFORT_SLIDER } from './effortslider.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {{ id: string, name: string, efforts: readonly string[] }} PickModel id: '' for the agent's own */

/** The efforts Copilot takes at its start (--reasoning-effort): its models that think take these. */
const COPILOT_EFFORTS = Object.freeze(['low', 'medium', 'high']);
/** What the menu adds to the agent already in the terminal. */
const HERE = ' · in this terminal';

/** The agent's own model, its first row. @param {readonly string[]} efforts */
const ownModel = efforts => ({ id: '', name: DEFAULT_MODEL_LABEL, efforts });

/**
 * Each agent's models, with the efforts each takes. Codex's and Copilot's lists are read fresh: they may have more now.
 * @type {Readonly<Record<string, () => Promise<PickModel[]>>>}
 */
const MODELS = Object.freeze({
  // The newest of each family only: the status bar's picker has the older ones.
  [AGENT_KIND.claude]: async () => CLAUDE_MODELS.map(m => ({ id: m.alias === 'default' ? '' : m.alias, name: m.label, efforts: CLAUDE_EFFORTS })),
  [AGENT_KIND.codex]: async () => [ownModel([]), ...(await freshCodexModels()).map(m => ({ id: m.slug, name: m.name, efforts: (m.efforts?.length ?? 0) > 1 ? m.efforts ?? [] : [] }))],
  [AGENT_KIND.copilot]: async () => [ownModel(COPILOT_EFFORTS), ...(await freshCopilotModels()).map(id => ({ id, name: id, efforts: COPILOT_EFFORTS }))],
  [AGENT_KIND.openCode]: async () => [ownModel([])],
});

/** The agents the picker offers: installed here, and started on a prompt by Termilly. */
export const pickableAgents = () => installedAgents().filter(kind => STARTED_AGENTS.includes(kind));

/**
 * What a pick's model is called, from what's known now (no waiting): for the card's field.
 * @param {AgentPick} pick
 */
export const modelNameOf = pick => (pick.model ? NAME_OF[pick.agent]?.(pick.model) ?? pick.model : '');

/** What an agent calls its models, where it has names for them. @type {Readonly<Record<string, (id: string) => string | undefined>>} */
const NAME_OF = Object.freeze({
  [AGENT_KIND.claude]: id => [...CLAUDE_MODELS, ...CLAUDE_OLDER_MODELS].find(m => m.alias === id)?.label,
  [AGENT_KIND.codex]: id => codexModels().find(m => m.slug === id)?.name,
});

/**
 * The effort slider under the models, for the model picked; null when it takes none.
 * @param {PickModel | undefined} model
 * @param {AgentPick} pick
 * @param {(pick: AgentPick) => void} onPick
 */
function effortFooter(model, pick, onPick) {
  if (!model?.efforts.length) return null;
  const levels = model.efforts;
  const footer = effortFooterBox();
  const draw = (/** @type {string} */ current, focus = false) => {
    footer.innerHTML = effortSliderHtml({ levels, current: current || null, disabled: false, title: `Effort for ${model.name}` });
    const slider = /** @type {HTMLElement} */ (footer.querySelector(EFFORT_SLIDER));
    wireEffortSlider(slider, { levels, current: current || null, onPick: level => {
      onPick({ ...pick, effort: level });
      draw(level, true);
    } });
    if (focus) slider.focus();
  };
  draw(levels.includes(pick.effort) ? pick.effort : '');
  return footer;
}

/**
 * Opens the picker under a field.
 * @param {HTMLElement} anchor
 * @param {AgentPick} pick the one picked now
 * @param {(pick: AgentPick) => void} onPick
 * @param {{ here?: string | null, hereOnly?: boolean }} [options] here: the agent in this terminal, named so;
 *   hereOnly: it is one row (it goes on in its own session, with its own model)
 */
export async function openAgentPicker(anchor, pick, onPick, { here = null, hereOnly = false } = {}) {
  const agents = pickableAgents();
  const lists = await Promise.all(agents.map(kind => MODELS[kind]?.() ?? Promise.resolve([ownModel([])])));
  if (!anchor.isConnected) return;
  /** @type {import('./popups.js').MenuEntry[]} */
  const items = agents.flatMap((kind, i) => {
    const heading = { label: `${agentKind(kind).name}${kind === here ? HERE : ''}`, heading: true };
    if (kind === here && hereOnly) {
      return [heading, { label: agentKind(kind).short, picked: pick.agent === kind, action: () => onPick({ agent: kind, model: '', effort: '' }) }];
    }
    return [heading, ...lists[i].map(m => ({
      label: m.name, picked: pick.agent === kind && pick.model === m.id,
      action: () => onPick({ agent: kind, model: m.id, effort: m.efforts.includes(pick.effort) ? pick.effort : '' }),
    }))];
  });
  const at = agents.indexOf(pick.agent);
  const model = at < 0 || (pick.agent === here && hereOnly) ? undefined : lists[at].find(m => m.id === pick.model);
  showMenu(items, anchor, { side: SIDE.below, footer: effortFooter(model, pick, onPick) ?? undefined });
}
