// @ts-check
// A repository's set-up command at work (research/mockups/worktrees, Set-up): after a first prompt made a worktree
// (js/worksin.js) and before the agent starts there, the command runs in it (WorktreeSetup.cs). A card in the chat the
// prompt was sent from says how it stands; the prompt is kept and sent after. A command that fails or is stopped
// leaves the call to the user: start the agent anyway, run it again, or remove the worktree.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { state, runningAgent, on, EVENTS, GROUPS } from './store.js';
import { updateSettings } from './preferences.js';
import { agentKind } from './agentkinds.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { modal, FORM_DIALOG } from './dialogs.js';
import { elapsedText } from './compactsteps.js';
import { SECOND_MS } from './util.js';
import { SETUP, ACTION, ACTION_LABEL, TITLE, startLabel, waitsNote, commandFor, withCommand, ended, actionsOf, stateText } from './worktreesetuprules.js';

/**
 * A set-up under way in a terminal's chat. pick: what the user's choice is told to, while the card waits for one;
 * skipped: the user skipped the rest, so the agent starts however the command ends; ending: the command was told to
 * end (skipped or stopped) and hasn't yet, so its buttons do nothing more.
 * @typedef {{ state: string, command: string, prompt: string, branch: string, path: string, startedAt: number, output: string, exitCode?: number,
 *   skipped: boolean, ending: boolean, pick: ((action: string) => void) | null }} Setup
 */

/** @type {WeakMap<Tab, Setup>} */
const setups = new WeakMap();
/** What draws a terminal's chat again. @type {WeakMap<Tab, () => void>} */
const redraws = new WeakMap();

/** How a set-up ended for the prompt: on to the agent, the worktree is to go, or its terminal was closed meanwhile. */
export const SETUP_END = Object.freeze({ go: 'go', remove: 'remove', closed: 'closed' });
/** The card's buttons say what they do in this. */
const ACTION_ATTR = 'data-setup';
const NAME = 'command';

/** @param {string} repo a repository's folder */
export const setupCommand = repo => commandFor(state.settings.agents.setupCommands, repo);

/** @param {Tab} tab */
const redraw = tab => redraws.get(tab)?.();

/**
 * Runs the command once: the card says it runs, then how it ended.
 * @param {Tab} tab
 * @param {Setup} setup
 */
async function runOnce(tab, setup) {
  Object.assign(setup, { state: SETUP.running, startedAt: Date.now(), output: '', exitCode: undefined, skipped: false, ending: false });
  redraw(tab);
  const answer = await request(PAGE.worktreeSetup, { path: setup.path, command: setup.command });
  setup.state = setup.skipped ? SETUP.done : ended(answer);
  setup.exitCode = answer.ok ? answer.exitCode : undefined;
  setup.output = (answer.ok ? answer.output : answer.message) ?? '';
  redraw(tab);
}

/**
 * Sets a new worktree up with its repository's command, with a card in the chat of the terminal the prompt came from.
 * Resolves when the agent may start (the command worked, was skipped, or the user said to start anyway), when the
 * worktree is to be removed, or when the terminal was closed.
 * @param {Tab} tab
 * @param {{ path: string, branch: string }} made the worktree
 * @param {string} command
 * @param {string} prompt what the agent gets after: shown over the card meanwhile
 * @returns {Promise<string>} one of SETUP_END
 */
export async function setUp(tab, made, command, prompt) {
  /** @type {Setup} */
  const setup = { state: SETUP.running, command, prompt, branch: made.branch, path: made.path, startedAt: Date.now(), output: '', skipped: false, ending: false, pick: null };
  setups.set(tab, setup);
  // The card counts how long it has run.
  const tick = setInterval(() => { if (setup.state === SETUP.running) redraw(tab); }, SECOND_MS);
  try {
    for (;;) {
      await runOnce(tab, setup);
      if (!state.tabs.has(tab.id)) return SETUP_END.closed;
      if (setup.state === SETUP.done) return SETUP_END.go;
      const action = await new Promise(resolve => { setup.pick = resolve; });
      setup.pick = null;
      if (action !== ACTION.again) return action === ACTION.start ? SETUP_END.go : action === ACTION.remove ? SETUP_END.remove : SETUP_END.closed;
    }
  } finally {
    clearInterval(tick);
    setups.delete(tab);
    redraw(tab);
  }
}

// A terminal closed while its worktree is set up: the command ends with it, and nothing waits for a choice.
on(EVENTS.tabClosed, tab => {
  const setup = setups.get(/** @type {Tab} */ (tab));
  if (!setup) return;
  if (setup.state === SETUP.running) send(PAGE.worktreeSetupStop, { path: setup.path });
  setup.pick?.(SETUP_END.closed);
});

/**
 * @param {Tab} tab
 * @param {string} action
 */
const buttonHtml = (tab, action) => {
  const label = action === ACTION.start ? startLabel(agentKind(runningAgent(tab) ?? '').short) : ACTION_LABEL[/** @type {keyof typeof ACTION_LABEL} */ (action)];
  return `<button class="btn small${action === ACTION.start ? ' primary' : ''}" ${ACTION_ATTR}="${action}">${escapeHtml(label)}</button>`;
};

/**
 * The card of the set-up under way in a terminal's chat, under the prompt that waits for it; nothing when there is none.
 * @param {Tab} tab
 */
export function setupHtml(tab) {
  const setup = setups.get(tab);
  if (!setup || setup.state === SETUP.done) return '';
  const running = setup.state === SETUP.running;
  const says = stateText({ state: setup.state, elapsed: elapsedText(Date.now() - setup.startedAt), exitCode: setup.exitCode });
  return `<div class="cv-lines"><div class="cv-prompt">${escapeHtml(setup.prompt)}</div></div><div class="cv-setup ${setup.state}"><div class="cv-setup-top"><span class="cv-setup-dot"></span><span class="cv-setup-who">${TITLE[/** @type {keyof typeof TITLE} */ (setup.state)]}</span>`
    + `<span class="cv-setup-job">${escapeHtml(running ? setup.branch : setup.command)}</span><span class="cv-setup-state">${escapeHtml(says)}</span></div>`
    + `<pre class="cv-setup-out">${escapeHtml(running || !setup.output ? setup.command : setup.output)}</pre>`
    + `<div class="cv-setup-acts">${actionsOf(setup.state).map(a => buttonHtml(tab, a)).join('')}</div>`
    + `${running ? `<div class="cv-setup-note">${escapeHtml(waitsNote(agentKind(runningAgent(tab) ?? '').short))}</div>` : ''}</div>`;
}

/**
 * Wires the card's buttons in a terminal's chat.
 * @param {Tab} tab
 * @param {HTMLElement} el the chat
 * @param {() => void} draw draws the chat again
 */
export function wireSetup(tab, el, draw) {
  redraws.set(tab, draw);
  el.addEventListener('click', e => {
    const action = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${ACTION_ATTR}]`))?.getAttribute(ACTION_ATTR);
    const setup = setups.get(tab);
    if (!action || !setup) return;
    if (action !== ACTION.skip && action !== ACTION.stop) return void setup.pick?.(action);
    // Skipping and stopping both end the command, once; a skipped one goes on to the agent.
    if (setup.ending || setup.state !== SETUP.running) return;
    setup.ending = true;
    setup.skipped = action === ACTION.skip;
    send(PAGE.worktreeSetupStop, { path: setup.path });
  });
}

/**
 * Asks for a repository's set-up command, and keeps it (a blank one: none).
 * @param {string} repo the repository's folder
 * @param {string} name the repository's name
 */
export function editSetupCommand(repo, name) {
  return modal(FORM_DIALOG, `
    <h3>Set-up command</h3>
    <p class="dialog-sub">Runs in each new worktree of ${escapeHtml(name)} before the agent starts.</p>
    <label class="dialog-field">Command
      <input class="field" name="${NAME}" value="${escapeHtml(setupCommand(repo))}" placeholder="e.g. npm ci" spellcheck="false" autofocus>
    </label>
    <div class="dialog-actions">
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn primary" data-ok>Save</button>
    </div>`, (dialog, close) => ({
    submit: () => {
      const typed = /** @type {HTMLInputElement} */ (dialog.querySelector(`[name="${NAME}"]`)).value;
      updateSettings(GROUPS.agents, { setupCommands: withCommand(state.settings.agents.setupCommands, repo, typed) });
      close(true);
    },
  }));
}
