// @ts-check
// One agent picker for each place an agent is picked to start later (the done card's reviewer and fixer,
// research/mockups/reviewer-picker A): a line on top says who is picked, the agents installed here are tabs with one
// agent's models under them, and under those the effort slider of the model picked, named after it, with that model's
// own stops. Agents whose effort can't be given at the start (OpenCode) have no slider. It stays open while agent,
// model and effort are picked; what it shows is js/agentpickrules.js.

import { installedAgents } from './store.js';
import { showMenu, SIDE } from './popups.js';
import { pickerView, pickerHeaderHtml, PICKER } from './agentpickrules.js';
import { AGENT_KIND } from './constants.js';
import { STARTED_AGENTS } from './teamagentwords.js';
import { CLAUDE_MODELS, CLAUDE_OLDER_MODELS, CLAUDE_DEFAULT_ALIAS, DEFAULT_MODEL_LABEL } from './agentmodels.js';
import { freshCodexModels, codexModels } from './codexmodels.js';
import { freshCopilotModels } from './copilotmodels.js';
import { effortSliderHtml, wireEffortSlider, effortFooterBox, EFFORT_SLIDER } from './effortslider.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {import('./agentpickrules.js').PickModel} PickModel */
/** @typedef {import('./agentpickrules.js').PickerView} PickerView */

/** The efforts Copilot takes at its start (--reasoning-effort): its models that think take these. */
const COPILOT_EFFORTS = Object.freeze(['low', 'medium', 'high']);
/** The picker's class (css/modelpicker.css), and its top's. */
export const PICKER_CLASS = 'agent-picker';
const HEADER_CLASS = 'agent-pick-top';
/** The top's role: not one of the menu's rows, as its tabs and button say what they are. */
const NOT_A_ROW = 'presentation';
/** The keys that go to the next agent's tab, and which way. @type {Readonly<Record<string, number>>} */
const TAB_KEYS = Object.freeze({ ArrowLeft: -1, ArrowRight: 1 });
/** Where the keys go once the picker is drawn again: its first row, the slider just moved, or the tab just opened. */
const KEYS_ON = Object.freeze({ rows: 'rows', slider: 'slider', tab: 'tab' });

/** The agent's own model, its first row. @param {readonly string[]} efforts */
const ownModel = efforts => ({ id: '', name: DEFAULT_MODEL_LABEL, efforts });

/**
 * Each agent's models, with the efforts each takes. Codex's and Copilot's lists are read fresh: they may have more now.
 * @type {Readonly<Record<string, () => Promise<PickModel[]>>>}
 */
const MODELS = Object.freeze({
  // The newest of each family only: the status bar's picker has the older ones.
  [AGENT_KIND.claude]: async () => CLAUDE_MODELS.map(m => ({ id: m.alias === CLAUDE_DEFAULT_ALIAS ? '' : m.alias, name: m.label, efforts: m.efforts })),
  [AGENT_KIND.codex]: async () => [ownModel([]), ...(await freshCodexModels()).map(m => ({ id: m.slug, name: m.name, efforts: (m.efforts?.length ?? 0) > 1 ? m.efforts ?? [] : [] }))],
  [AGENT_KIND.copilot]: async () => [ownModel(COPILOT_EFFORTS), ...(await freshCopilotModels()).map(id => ({ id, name: id, efforts: COPILOT_EFFORTS }))],
  [AGENT_KIND.openCode]: async () => [ownModel([])],
});

/**
 * An agent's models with the efforts each takes, its own model first.
 * @param {string} kind
 * @returns {Promise<PickModel[]>}
 */
export const modelsOf = kind => MODELS[kind]?.() ?? Promise.resolve([ownModel([])]);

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
 * @param {PickerView['slider']} slider
 * @param {(level: string) => void} onPick
 */
export function effortFooter(slider, onPick) {
  if (!slider) return null;
  const footer = effortFooterBox();
  footer.innerHTML = effortSliderHtml({ levels: slider.levels, current: slider.current || null, disabled: false, of: slider.of });
  wireEffortSlider(/** @type {HTMLElement} */ (footer.querySelector(EFFORT_SLIDER)), { levels: slider.levels, current: slider.current || null, onPick });
  return footer;
}

/**
 * The picker's top: who is picked with Reset, and the agents' tabs.
 * @param {PickerView} view
 * @param {string} title
 * @param {{ reset: () => void, show: (agent: string) => void }} does
 */
export function pickerHeader(view, title, does) {
  const header = document.createElement('div');
  header.className = HEADER_CLASS;
  header.setAttribute('role', NOT_A_ROW);
  header.innerHTML = pickerHeaderHtml(view, title);
  header.addEventListener('click', e => {
    const target = /** @type {HTMLElement} */ (e.target);
    const tab = /** @type {HTMLElement | null} */ (target.closest(`[${PICKER.agent}]`));
    if (target.closest(`[${PICKER.reset}]`)) does.reset();
    else if (tab) does.show(tab.getAttribute(PICKER.agent) ?? '');
  });
  // Left and Right go from tab to tab, as in a row of tabs anywhere.
  header.addEventListener('keydown', e => {
    const step = TAB_KEYS[/** @type {KeyboardEvent} */ (e).key];
    const at = view.tabs.findIndex(tab => tab.on);
    if (!step || !(/** @type {HTMLElement} */ (e.target)).closest(`[${PICKER.agent}]`)) return;
    e.preventDefault();
    e.stopPropagation();
    does.show(view.tabs[(at + step + view.tabs.length) % view.tabs.length].kind);
  });
  return header;
}

/**
 * Opens the picker under a field.
 * @param {HTMLElement} anchor
 * @param {AgentPick} pick the one picked now
 * @param {(pick: AgentPick) => void} onPick
 * @param {{ title: string, own?: AgentPick | null, here?: string | null, hereOnly?: boolean }} options title: what is
 *   picked ("Reviewer"); own: the pick Termilly makes itself, which Reset goes back to; here: the agent in this
 *   terminal; hereOnly: it is one row (it goes on in its own session, with its own model)
 */
export async function openAgentPicker(anchor, pick, onPick, { title, own = null, here = null, hereOnly = false }) {
  const agents = pickableAgents();
  const lists = await Promise.all(agents.map(modelsOf));
  if (!anchor.isConnected) return;
  const models = Object.fromEntries(agents.map((kind, i) => [kind, lists[i]]));
  // A pick draws the card again, with a new field in the old one's place: the picker stays where it opened.
  const place = anchor.getBoundingClientRect();
  /**
   * Draws the picker for what's picked now: it stays open while agent, model and effort are picked.
   * @param {AgentPick} now
   * @param {string} shown the agent whose tab is open
   * @param {string} [keys] where the keys go, one of KEYS_ON
   */
  const draw = (now, shown, keys = KEYS_ON.rows) => {
    const at = anchor.isConnected ? anchor : place;
    const view = pickerView({ models, pick: now, shown, own, here, hereOnly });
    const picks = (/** @type {AgentPick} */ next, /** @type {string} */ keysOn = KEYS_ON.rows) => {
      onPick(next);
      draw(next, next.agent, keysOn);
    };
    const menu = showMenu(view.rows.map(row => ({ label: row.label, picked: row.picked, action: () => picks(row.pick) })), at, {
      side: SIDE.below, className: PICKER_CLASS,
      header: pickerHeader(view, title, { reset: () => { if (own) picks(own); }, show: agent => draw(now, agent, KEYS_ON.tab) }),
      footer: effortFooter(view.slider, level => picks({ ...now, effort: level }, KEYS_ON.slider)) ?? undefined,
    });
    const focused = keys === KEYS_ON.slider ? EFFORT_SLIDER : keys === KEYS_ON.tab ? `[${PICKER.agent}].on` : null;
    if (focused) /** @type {HTMLElement | null} */ (menu.querySelector(focused))?.focus();
  };
  draw(pick, agents.includes(pick.agent) ? pick.agent : agents[0] ?? pick.agent);
}
