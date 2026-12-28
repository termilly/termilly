// @ts-check
// The status bar's model picker: the models the agent in a terminal can switch to, its current one ticked; Claude
// Code's older models fold away, and the agent's effort is a slider under them. Picking types the agent's own command
// into the terminal (/model opus, /effort high, /model gpt-6.1-sol --reasoning=high), as the user would. Only between
// turns: typed while the agent works, it would land in its prompt instead.

import { emit, EVENTS, runningAgent } from './store.js';
import { showMenu, SIDE, CHEVRON } from './popups.js';
import { usageOf, modelName } from './claudeusage.js';
import { freshCodexModels, codexStartModel, codexModels, codexStartEffort, keepCodexPick } from './codexmodels.js';
import { isRemoteAgent } from './planchoice.js';
import { freshCopilotModels } from './copilotmodels.js';
import { typeWithDrawerShut } from './compact.js';
import { switchConfirmKey } from './modelswitchask.js';
import { isAgentWorking } from './agentline.js';
import { agentKind } from './agentkinds.js';
import { AGENT_KIND } from './constants.js';
import { CLAUDE_MODELS, CLAUDE_OLDER_MODELS, claudeEffortsOf, runsClaudeModel } from './agentmodels.js';
import { effortSliderHtml, wireEffortSlider, effortFooterBox, EFFORT_SLIDER } from './effortslider.js';

/** The agents' command that changes the model, Claude Code's that changes its effort, and how Codex's /model takes one. */
const MODEL_COMMAND = '/model';
const EFFORT_COMMAND = '/effort';
const CODEX_EFFORT_OPTION = '--reasoning=';
/** The row that unfolds Claude Code's older models, and the heading over them once unfolded. */
export const OLDER_MODELS = 'Older models';
/** The picker's class (css/modelpicker.css: narrow). */
const PICKER_CLASS = 'model-picker';
/** The status bar's model item, the picker's anchor (js/statusbar.js). */
const MODEL_ITEM = '[data-sb="model"]';
/** The role of a part of the menu that isn't one of its items. */
/** How long a picked effort shows while the status line keeps saying the old one: Claude Code didn't take it. */
const PICK_KEPT_MS = 15_000;
/** What the picker's rows and slider say while the agent works. @param {string} kind */
const busyTitle = kind => `${agentKind(kind).short} is working. The model changes between turns.`;

/**
 * The model the session runs now (its id, "claude-opus-5-5" or "gpt-6.1-sol"), as its last reply said, else as its
 * status line said (on a server or in WSL there's no transcript; the status bar names the same one).
 * @param {Tab} tab
 */
const currentModel = tab => usageOf(tab)?.model ?? (agentKind(runningAgent(tab)).usage?.statusLine ? tab.claude?.model : null) ?? '';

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
 * What the model in a terminal is called: the one just picked, else the session's (on a server or in WSL there's no
 * transcript: the one its status line reported), else, before its first reply, the one it starts with or the agent's name.
 * @param {Tab} tab
 * @param {string} kind
 */
export function shownModelName(tab, kind) {
  const model = usageOf(tab)?.model ?? tab.claude?.model ?? startModelOf(kind);
  return pickedModel(tab) ?? (model ? modelName(model) : agentKind(kind).short);
}

/** Where a picked effort is kept until the agent says its own. @type {Readonly<Record<string, (tab: Tab, level: string) => void>>} */
const KEEPS_EFFORT = Object.freeze({
  [AGENT_KIND.claude]: (tab, level) => void pickedEffort.set(tab.id, { level, from: reportedEffort(tab), at: Date.now() }),
  [AGENT_KIND.codex]: (tab, level) => void codexEffort.set(tab.id, { level, session: null }),
});

/**
 * An agent was started in a terminal on a model and an effort: they show until its session says its own, and what was
 * picked for the one before is forgotten.
 * @param {Tab} tab
 * @param {import('./worktreereviewrules.js').AgentPick} pick
 */
export function startsOnPick(tab, { agent, model, effort }) {
  picked.delete(tab.id);
  pickedEffort.delete(tab.id);
  codexEffort.delete(tab.id);
  if (model) picked.set(tab.id, { model, name: modelName(model), from: currentModel(tab) });
  if (effort) KEEPS_EFFORT[agent]?.(tab, effort);
  emit(EVENTS.claudeUsage, tab);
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
 * The effort just picked for a terminal's Codex, and the session it was picked in: Codex's files don't say which effort
 * a session runs, so until the session changes the picker and the status bar show the pick.
 * @type {Map<string, { level: string | null, session: string | null }>}
 */
const codexEffort = new Map();

/** The Codex model ticked in a terminal, from Codex's list. @param {Tab} tab */
const codexModelOf = tab => codexModels().find(m => m.slug === tickedModel(tab, AGENT_KIND.codex));

/** The effort a terminal's Codex runs at: the one just picked in this session, else the one it starts with. @param {Tab} tab */
function codexShownEffort(tab) {
  const pick = codexEffort.get(tab.id);
  const session = tab.agent?.session ?? null;
  if (pick && !pick.session) pick.session = session; // picked before Codex said its session: this one
  else if (pick && session && pick.session !== session) codexEffort.delete(tab.id);
  return codexEffort.has(tab.id) ? codexEffort.get(tab.id)?.level ?? null : codexStartEffort(codexModelOf(tab));
}

/**
 * The effort the agent in a terminal runs at, for the status bar: null where it isn't known.
 * @param {Tab} tab
 * @param {string} kind
 */
export const shownEffortOf = (tab, kind) => EFFORT_OF[kind]?.(tab) ?? null;

/** Where each agent's effort is known: Claude Code's status line, Codex's pick or files. @type {Readonly<Record<string, (tab: Tab) => string | null>>} */
const EFFORT_OF = Object.freeze({ [AGENT_KIND.claude]: tab => shownEffort(tab), [AGENT_KIND.codex]: tab => codexShownEffort(tab) });

/**
 * The picker's commands waiting in a terminal while one is being typed (two typed at once would run together on one
 * line): each is typed after the one before; of the same command, only the last picked meanwhile.
 * @type {Map<string, string[]>}
 */
const waitingCommands = new Map();

/**
 * Switches the model: its command, and the pick kept for the status bar meanwhile.
 * @param {Tab} tab
 * @param {string} model
 * @param {string} name what the status bar calls it meanwhile
 * @param {string} [options] what the command takes after the model (Codex's effort)
 */
async function typeModel(tab, model, name, options = '') {
  // Kept at once: a model picked while this one is still being typed is the later pick, and must stay the one shown.
  picked.set(tab.id, { model, name, from: currentModel(tab) });
  emit(EVENTS.claudeUsage, tab);
  await typeInTurn(tab, `${MODEL_COMMAND} ${model}${options}`);
}

/**
 * Switches Claude Code's effort (it keeps it as its default for new sessions too, as /model does the model).
 * @param {Tab} tab
 * @param {string} level
 */
function typeEffort(tab, level) {
  pickedEffort.set(tab.id, { level, from: reportedEffort(tab), at: Date.now() });
  emit(EVENTS.claudeUsage, tab);
  return typeInTurn(tab, `${EFFORT_COMMAND} ${level}`);
}

/** A command's name, its first word. @param {string} command */
const commandName = command => command.split(' ', 1)[0];

/**
 * How the agent's own question about a command is answered: only Claude Code's "Switch model?" about its /model. A
 * question another command or agent finds on the screen is the user's own.
 * @param {Tab} tab
 * @param {string} command
 */
function confirmsOf(tab, command) {
  const kind = runningAgent(tab);
  return kind && agentKind(kind).asksToSwitchModel && commandName(command) === MODEL_COMMAND ? switchConfirmKey : undefined;
}

/**
 * Types one of the picker's commands, after the one on its way if there is one.
 * @param {Tab} tab
 * @param {string} command
 */
async function typeInTurn(tab, command) {
  const waiting = waitingCommands.get(tab.id);
  if (waiting) {
    waitingCommands.set(tab.id, [...waiting.filter(c => commandName(c) !== commandName(command)), command]);
    return;
  }
  waitingCommands.set(tab.id, []);
  try {
    for (let next = /** @type {string | undefined} */ (command); next; next = waitingCommands.get(tab.id)?.shift()) await typeWithDrawerShut(tab, next, confirmsOf(tab, next));
  } finally {
    waitingCommands.delete(tab.id);
  }
}

/**
 * Codex's /model with the effort it should run at, when the model takes that effort; without, Codex uses the model's own.
 * @param {import('./codexmodels.js').CodexModel} model
 * @param {string | null} level
 */
export function codexModelCommand(model, level) {
  const effort = level && model.efforts?.includes(level) ? level : null;
  return { options: effort ? ` ${CODEX_EFFORT_OPTION}${effort}` : '', effort: effort ?? model.defaultEffort ?? null };
}

/**
 * A pick for a terminal's Codex: what its /model takes for it. Codex's /model with a model after it changes the session
 * only, so a pick on this computer is kept for new sessions too, as one in Codex's own list is (Claude Code's /model
 * and /effort keep theirs themselves).
 * @param {Tab} tab
 * @param {import('./codexmodels.js').CodexModel} model
 * @param {string | null} level
 */
function codexPick(tab, model, level) {
  const { options, effort } = codexModelCommand(model, level);
  codexEffort.set(tab.id, { level: effort, session: tab.agent?.session ?? null });
  if (!isRemoteAgent(tab)) keepCodexPick(model.slug, effort);
  return options;
}

/**
 * Switches Codex's model, keeping its effort where the new model takes it.
 * @param {Tab} tab
 * @param {import('./codexmodels.js').CodexModel} model
 * @param {string | null} level
 */
async function typeCodexModel(tab, model, level) {
  await typeModel(tab, model.slug, model.name, codexPick(tab, model, level));
}

/**
 * Switches Codex's effort: its /model again, for the model it runs, with the effort.
 * @param {Tab} tab
 * @param {import('./codexmodels.js').CodexModel} model
 * @param {string} level
 */
function typeCodexEffort(tab, model, level) {
  const options = codexPick(tab, model, level);
  emit(EVENTS.claudeUsage, tab);
  return typeInTurn(tab, `${MODEL_COMMAND} ${model.slug}${options}`);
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
  if (!CLAUDE_OLDER_MODELS.length) return CLAUDE_MODELS.map(item);
  return [
    ...CLAUDE_MODELS.map(item),
    ...(shown
      ? [{ label: OLDER_MODELS, heading: true }, ...CLAUDE_OLDER_MODELS.map(item)]
      : [{ label: OLDER_MODELS, hint: CHEVRON, action: unfold }]),
  ];
}

/**
 * An agent's efforts for the slider: its levels, the one it runs at, and what picking one does.
 * @typedef {{ levels: readonly string[], current: () => string | null, pick: (level: string) => void }} EffortControl
 */

/**
 * The effort slider under the models: picking a level types it and moves the slider at once. Whether the agent works
 * is asked at each pick and each time the pointer comes over it, not only when the picker opened.
 * @param {Tab} tab
 * @param {string} kind
 * @param {EffortControl} control
 */
function effortFooter(tab, kind, { levels, current: shown, pick }) {
  const footer = effortFooterBox();
  const draw = (focus = false) => {
    const current = shown();
    const busy = isAgentWorking(tab);
    footer.innerHTML = effortSliderHtml({ levels, current, disabled: busy, title: busy ? busyTitle(kind) : '' });
    const slider = /** @type {HTMLElement} */ (footer.querySelector(EFFORT_SLIDER));
    wireEffortSlider(slider, { levels, current, onPick: level => {
      if (!isAgentWorking(tab)) pick(level);
      draw(true);
    } });
    if (focus) slider.focus(); // the new slider keeps the keys
  };
  footer.addEventListener('mouseenter', () => draw(footer.contains(footer.ownerDocument.activeElement)));
  draw();
  return footer;
}

/**
 * Codex's choices: the models its own /model lists, from its cache. Picking one keeps the effort where it can.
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
    action: () => typeCodexModel(tab, m, codexShownEffort(tab)),
  }));
}

/**
 * Codex's picker: its models, and the effort of the one it runs under them (none for a model that has no efforts).
 * @param {Tab} tab
 * @param {PickState} state
 * @param {import('./codexmodels.js').CodexModel[]} models
 * @returns {PickerParts}
 */
function codexPicker(tab, state, models) {
  const model = models.find(m => m.slug === tickedModel(tab, AGENT_KIND.codex));
  // A model with one effort has nothing to pick.
  const levels = (model?.efforts?.length ?? 0) > 1 ? model?.efforts ?? [] : [];
  return {
    items: codexItems(tab, state, models),
    footer: model && levels.length ? effortFooter(tab, AGENT_KIND.codex, { levels, current: () => codexShownEffort(tab), pick: level => void typeCodexEffort(tab, model, level) }) : undefined,
  };
}

/** What Copilot's /model takes to let Copilot pick the model itself, and what the picker calls it. */
const COPILOT_AUTO = Object.freeze({ model: 'auto', label: 'Auto' });

/**
 * Copilot's choices: Auto, then the models its account may use, the one it runs ticked (Auto when just picked: Copilot
 * then names the model it chose).
 * @param {string} ticked the model to tick
 * @param {PickState} state
 * @param {string[]} models
 * @param {(model: string, label: string) => void} pick
 * @returns {import('./popups.js').MenuItem[]}
 */
export function copilotModelItems(ticked, state, models, pick) {
  const auto = ticked === COPILOT_AUTO.model;
  return [
    { label: COPILOT_AUTO.label, picked: auto, ...state, action: () => pick(COPILOT_AUTO.model, COPILOT_AUTO.label) },
    ...models.map(id => ({ label: id, picked: !auto && id === ticked, ...state, action: () => pick(id, id) })),
  ];
}

/**
 * Copilot's picker: its models; Copilot takes no effort while it runs.
 * @param {Tab} tab
 * @param {PickState} state
 * @param {string[]} models
 * @returns {PickerParts}
 */
const copilotPicker = (tab, state, models) =>
  ({ items: copilotModelItems(tickedModel(tab, AGENT_KIND.copilot), state, models, (model, label) => void typeModel(tab, model, label)) });

/**
 * What the picker shows for an agent: its models, and its effort slider under them.
 * @typedef {{ items: import('./popups.js').MenuEntry[], footer?: HTMLElement }} PickerParts
 * @typedef {{ disabled: boolean, title: string }} PickState
 * @typedef {{ tab: Tab, reopen: () => void }} PickerAt reopen: draws the picker again with the older models unfolded
 */

/**
 * Claude Code's picker: its models, and its effort under them.
 * @param {PickerAt} at
 * @param {PickState} state
 * @param {boolean} older whether its older models are unfolded
 * @returns {PickerParts}
 */
function claudePicker({ tab, reopen }, state, older) {
  const model = tickedModel(tab, AGENT_KIND.claude);
  const unfold = () => setTimeout(reopen);
  const effort = { levels: claudeEffortsOf(model), current: () => shownEffort(tab), pick: (/** @type {string} */ level) => void typeEffort(tab, level) };
  // A model that takes no effort (Claude Code lists none for it) has no slider.
  return { items: claudeModelItems(model, state, older, (alias, label) => typeModel(tab, alias, label), unfold), footer: effort.levels.length ? effortFooter(tab, AGENT_KIND.claude, effort) : undefined };
}

/**
 * Each agent's picker. Codex's list is read fresh each time (it may have fetched new models), and waited for: before a
 * session's first prompt nothing else has asked for it yet.
 * @type {Readonly<Record<string, (at: PickerAt) => Promise<(state: PickState, older: boolean) => PickerParts>>>}
 */
const MODELS_OF = Object.freeze({
  [AGENT_KIND.claude]: async at => (state, older) => claudePicker(at, state, older),
  [AGENT_KIND.codex]: async ({ tab }) => {
    const models = await freshCodexModels();
    return state => codexPicker(tab, state, models);
  },
  [AGENT_KIND.copilot]: async ({ tab }) => {
    const models = await freshCopilotModels();
    return state => copilotPicker(tab, state, models);
  },
});

/** Whether an agent's model can be picked here. @param {string} kind */
export const picksModel = kind => !!MODELS_OF[kind];

/**
 * The rows and the slider that change the model and effort of the agent in a terminal, for a picker; null for an agent
 * whose model can't be changed while it runs.
 * @param {Tab} tab
 * @param {string} kind
 * @param {(older: boolean) => void} redraw draws that picker again, with Claude Code's older models unfolded
 * @returns {Promise<((older: boolean) => PickerParts) | null>}
 */
export async function modelPartsOf(tab, kind, redraw) {
  const parts = await MODELS_OF[kind]?.({ tab, reopen: () => redraw(true) });
  if (!parts) return null;
  return older => {
    const busy = isAgentWorking(tab);
    return parts({ disabled: busy, title: busy ? busyTitle(kind) : '' }, older);
  };
}

/**
 * Opens the picker over the model in a terminal's status bar.
 * @param {Tab} tab
 * @param {HTMLElement} anchor
 * @param {string} kind the agent running there (AGENT_KIND)
 * @param {{ older?: boolean }} [options] older: Claude Code's older models unfolded
 */
export async function openModelPicker(tab, anchor, kind, { older = false } = {}) {
  // The status bar may have drawn its item again meanwhile: the picker opens over the one there now.
  const parts = await modelPartsOf(tab, kind, () => {
    const now = anchor.isConnected ? anchor : /** @type {HTMLElement | null} */ (tab.view?.status?.querySelector(MODEL_ITEM) ?? null);
    if (now) void openModelPicker(tab, now, kind, { older: true });
  });
  if (!parts || !anchor.isConnected) return;
  const { items, footer } = parts(older);
  const menu = showMenu(items, anchor, { side: SIDE.above, className: PICKER_CLASS, footer });
  // Unfolded, the keys start at the first older model.
  if (older) /** @type {HTMLElement | null} */ (Array.from(menu.querySelectorAll('.menu-group')).at(-1)?.nextElementSibling ?? null)?.focus();
}
