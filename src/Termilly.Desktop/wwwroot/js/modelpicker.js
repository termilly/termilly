// @ts-check
// The status bar's model picker: the models the agent in a terminal can switch to, under who makes them, its current
// one ticked; Claude Code's older models fold away, and its effort is a slider under them. Picking types the agent's own
// command into the terminal (/model opus, /model gpt-6.1-sol, /effort high), as the user would; the agent then says
// what it did. Only between turns: typed while the agent works, it would land in its prompt instead.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { emit, EVENTS, runningAgent } from './store.js';
import { showMenu, SIDE, CHEVRON } from './popups.js';
import { usageOf } from './claudeusage.js';
import { freshCodexModels, codexStartModel } from './codexmodels.js';
import { beforeEnter } from './api.js';
import { isAgentWorking } from './agentline.js';
import { agentKind } from './agentkinds.js';
import { AGENT_KIND } from './constants.js';
import { CLAUDE_MODELS, CLAUDE_OLDER_MODELS, CLAUDE_EFFORTS, runsClaudeModel } from './agentmodels.js';
import { effortSliderHtml, wireEffortSlider, EFFORT_SLIDER } from './effortslider.js';

/** The agents' command that changes the model, and Claude Code's that changes its effort. */
const MODEL_COMMAND = '/model';
const EFFORT_COMMAND = '/effort';

/** Who makes each agent's models: the heading over them. */
const MAKER = Object.freeze({ [AGENT_KIND.claude]: 'Anthropic', [AGENT_KIND.codex]: 'OpenAI' });
/** The row that unfolds Claude Code's older models, and the heading over them once unfolded. */
export const OLDER_MODELS = 'Older models';
/** The picker's class (css/modelpicker.css: narrow). */
const PICKER_CLASS = 'model-picker';
/** The status bar's model item, the picker's anchor (js/statusbar.js). */
const MODEL_ITEM = '[data-sb="model"]';
/** The role of a part of the menu that isn't one of its items. */
const PRESENTATION = 'presentation';
/** How long a picked effort shows while the status line keeps saying the old one: Claude Code didn't take it. */
const PICK_KEPT_MS = 15_000;
/** What the picker's rows and slider say while the agent works. @param {string} kind */
const busyTitle = kind => `${agentKind(kind).short} is working. The model changes between turns.`;

/**
 * The model the session runs now (its id, "claude-opus-5-5" or "gpt-6.1-sol"), as its last reply said, else as its
 * status line said (on a server or in WSL there's no transcript; the status bar names the same one).
 * @param {Tab} tab
 */
const currentModel = tab => usageOf(tab)?.model ?? (runningAgent(tab) === AGENT_KIND.claude ? tab.claude?.model : null) ?? '';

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
 * The effort level just picked in a terminal, and the one its status line said then: until it says another, the
 * status bar and the slider show the pick. If the
 * status line goes on saying the old one past PICK_KEPT_MS, Claude Code didn't take it, and the pick is dropped.
 * @type {Map<string, { level: string, from: string | null, at: number }>}
 */
const pickedEffort = new Map();

/** The effort its Claude Code's status line last said, for the session it runs now. @param {Tab} tab */
const reportedEffort = tab => {
  const said = tab.claude?.effort;
  return said && (!said.session || !tab.agent?.session || said.session === tab.agent.session) ? said.level : null;
};

/**
 * The effort a terminal's Claude Code runs at: the one just picked, else the one its status line said; null before either.
 * @param {Tab} tab
 */
export function shownEffort(tab) {
  const pick = pickedEffort.get(tab.id);
  if (pick && (reportedEffort(tab) !== pick.from || Date.now() - pick.at > PICK_KEPT_MS)) pickedEffort.delete(tab.id);
  return pickedEffort.get(tab.id)?.level ?? reportedEffort(tab);
}

/**
 * Efforts being typed into a terminal: while one is on its way, the last one picked meanwhile waits and is typed after
 * it (two commands typed at once would run together on one line).
 * @type {Map<string, { next: string | null }>}
 */
const typingEffort = new Map();

/**
 * Types an agent's command into the terminal, then Enter once the agent has taken it in.
 * @param {Tab} tab
 * @param {string} command
 */
async function typeCommand(tab, command) {
  send(PAGE.input, { id: tab.id, data: command });
  await beforeEnter(tab);
  send(PAGE.input, { id: tab.id, data: '\r' });
}

/**
 * Switches the model: its command, and the pick kept for the status bar meanwhile.
 * @param {Tab} tab
 * @param {string} model
 * @param {string} name what the status bar calls it meanwhile
 */
async function typeModel(tab, model, name) {
  await typeCommand(tab, `${MODEL_COMMAND} ${model}`);
  picked.set(tab.id, { model, name, from: currentModel(tab) });
  emit(EVENTS.claudeUsage, tab);
}

/**
 * Switches Claude Code's effort (it keeps it as its default for new sessions too, as /model does the model).
 * @param {Tab} tab
 * @param {string} level
 */
async function typeEffort(tab, level) {
  pickedEffort.set(tab.id, { level, from: reportedEffort(tab), at: Date.now() });
  emit(EVENTS.claudeUsage, tab);
  const typing = typingEffort.get(tab.id);
  if (typing) {
    typing.next = level;
    return;
  }
  const queue = { next: /** @type {string | null} */ (level) };
  typingEffort.set(tab.id, queue);
  try {
    while (queue.next) {
      const now = queue.next;
      queue.next = null;
      await typeCommand(tab, `${EFFORT_COMMAND} ${now}`);
    }
  } finally {
    typingEffort.delete(tab.id);
  }
}

/**
 * Claude Code's choices, names only: the newest of each family, then its older models, folded unless asked for or one
 * runs. A model is ticked when the session runs it (family and version) or it was just picked.
 * @param {string} model the model to tick
 * @param {{ disabled: boolean, title: string }} state
 * @param {boolean} older whether the older models were unfolded
 * @param {(alias: string, label: string) => void} pick
 * @param {() => void} unfold
 * @returns {import('./popups.js').MenuItem[]}
 */
export function claudeModelItems(model, state, older, pick, unfold) {
  /** @param {{ alias: string, label: string }} m @returns {import('./popups.js').MenuItem} */
  const item = m => ({ label: m.label, picked: runsClaudeModel(m, model), ...state, action: () => pick(m.alias, m.label) });
  const shown = older || CLAUDE_OLDER_MODELS.some(m => runsClaudeModel(m, model));
  return [
    { label: MAKER[AGENT_KIND.claude], heading: true },
    ...CLAUDE_MODELS.map(item),
    ...(shown
      ? [{ label: OLDER_MODELS, heading: true }, ...CLAUDE_OLDER_MODELS.map(item)]
      : [{ label: OLDER_MODELS, hint: CHEVRON, action: unfold }]),
  ];
}

/**
 * The effort slider under Claude Code's models: picking a level types it and moves the slider at once. Whether the
 * agent works is asked at each pick and each time the pointer comes over it, not only when the picker opened.
 * @param {Tab} tab
 */
function effortFooter(tab) {
  const footer = document.createElement('div');
  footer.className = 'menu-footer';
  footer.setAttribute('role', PRESENTATION); // not one of the menu's items: the slider inside says what it is
  const draw = (focus = false) => {
    const current = shownEffort(tab);
    const busy = isAgentWorking(tab);
    footer.innerHTML = effortSliderHtml({ levels: CLAUDE_EFFORTS, current, disabled: busy, title: busy ? busyTitle(AGENT_KIND.claude) : '' });
    const slider = /** @type {HTMLElement} */ (footer.querySelector(EFFORT_SLIDER));
    wireEffortSlider(slider, { levels: CLAUDE_EFFORTS, current, onPick: level => {
      if (!isAgentWorking(tab)) void typeEffort(tab, level);
      draw(true);
    } });
    if (focus) slider.focus(); // the new slider keeps the keys
  };
  footer.addEventListener('mouseenter', () => draw(footer.contains(footer.ownerDocument.activeElement)));
  draw();
  return footer;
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
  return [{ label: MAKER[AGENT_KIND.codex], heading: true }, ...models.map(m => ({
    label: m.name, picked: m.slug === model, ...state, title: state.title || (m.description ?? ''),
    action: () => typeModel(tab, m.slug, m.name),
  }))];
}

/**
 * What the picker shows for an agent: its models, and a control under them (Claude Code's effort slider).
 * @typedef {{ items: import('./popups.js').MenuEntry[], footer?: HTMLElement }} PickerParts
 * @typedef {{ disabled: boolean, title: string }} PickState
 * @typedef {{ tab: Tab, anchor: HTMLElement, older: boolean }} PickerAt
 */

/**
 * Claude Code's picker: its models, and its effort under them.
 * @param {PickerAt} at
 * @param {PickState} state
 * @returns {PickerParts}
 */
function claudePicker({ tab, anchor, older }, state) {
  const model = tickedModel(tab, AGENT_KIND.claude);
  // The status bar may have drawn its item again meanwhile: the picker opens over the one there now.
  const unfold = () => setTimeout(() => {
    const now = anchor.isConnected ? anchor : /** @type {HTMLElement | null} */ (tab.view?.status?.querySelector(MODEL_ITEM) ?? null);
    if (now) void openModelPicker(tab, now, AGENT_KIND.claude, { older: true });
  });
  return { items: claudeModelItems(model, state, older, (alias, label) => typeModel(tab, alias, label), unfold), footer: effortFooter(tab) };
}

/**
 * Each agent's picker. Codex's list is read fresh each time (it may have fetched new models), and waited for: before a
 * session's first prompt nothing else has asked for it yet.
 * @type {Readonly<Record<string, (at: PickerAt) => Promise<(state: PickState) => PickerParts>>>}
 */
const MODELS_OF = Object.freeze({
  [AGENT_KIND.claude]: async at => state => claudePicker(at, state),
  [AGENT_KIND.codex]: async ({ tab }) => {
    const models = await freshCodexModels();
    return state => ({ items: codexItems(tab, state, models) });
  },
});

/** Whether an agent's model can be picked here. @param {string} kind */
export const picksModel = kind => !!MODELS_OF[kind];

/**
 * Opens the picker over the model in a terminal's status bar.
 * @param {Tab} tab
 * @param {HTMLElement} anchor
 * @param {string} kind the agent running there (AGENT_KIND)
 * @param {{ older?: boolean }} [options] older: Claude Code's older models unfolded
 */
export async function openModelPicker(tab, anchor, kind, { older = false } = {}) {
  const parts = await MODELS_OF[kind]?.({ tab, anchor, older });
  if (!parts || !anchor.isConnected) return;
  const busy = isAgentWorking(tab);
  const { items, footer } = parts({ disabled: busy, title: busy ? busyTitle(kind) : '' });
  const menu = showMenu(items, anchor, { side: SIDE.above, className: PICKER_CLASS, footer });
  // Unfolded, the keys start at the first older model.
  if (older) /** @type {HTMLElement | null} */ (Array.from(menu.querySelectorAll('.menu-group')).at(-1)?.nextElementSibling ?? null)?.focus();
}
