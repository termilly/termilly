// @ts-check
// Quitting while something still runs (QuitGate.cs): whenever the user quits, the host asks (quit:ask) and this
// answers. A running command, or an agent at work or waiting for you, stops when Termilly quits, unless the background
// process keeps the shells. So then, as Settings › General allow, it asks first. The question counts down and quits
// by itself if nobody answers (closing for the night shouldn't hang on it).

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, tabTitle, saveNow, wsById } from './store.js';
import { modal } from './dialogs.js';
import { tabBadgeHtml } from './ui.js';
import { AGENT_STATE, QUIT_ANSWER } from './constants.js';
import { playQuitSound } from './sounds.js';
import { showClosing } from './closing.js';
import { focusTab } from './panes.js';
import { quitListHtml, quitLead, RUN_STATE } from './quitlist.js';

/** What an agent in these states is doing, as its row says it: it still has work it would lose. */
const AGENT_RUNS = Object.freeze({ [AGENT_STATE.working]: RUN_STATE.working, [AGENT_STATE.needsInput]: RUN_STATE.waits });
/** The question quits by itself after this many seconds, counted down on its Quit button. */
const QUIT_SECONDS = 30;
const SECOND_MS = 1000;
/** The quit question's class: a confirm dialog wide enough for its list (css/quit.css). */
const QUIT_DIALOG = 'confirm quit';

/**
 * The terminals quitting would stop: each with its name (its task's, for an agent), its workspace and what it does.
 * @returns {import('./quitlist.js').QuitRow[]}
 */
function busyTerminals() {
  return [...state.tabs.values()].filter(tab => !tab.virtual).flatMap(tab => {
    const agent = /** @type {Record<string, string>} */ (AGENT_RUNS)[tab.agent?.state ?? ''];
    if (!agent && !tab.busy) return [];
    const what = agent ? { state: agent } : { state: RUN_STATE.command, command: tab.busy ?? '' };
    return [{ id: tab.id, badge: tabBadgeHtml(tab), name: tabTitle(tab), workspace: wsById(tab.wsId)?.name ?? '', ...what }];
  });
}

/**
 * Asks whether to quit, counting down on the Quit button: true when the user quits or the count runs out, the
 * terminal's id when they pick Show on its row, false otherwise.
 * @param {import('./quitlist.js').QuitRow[]} busy
 * @returns {Promise<boolean | string>}
 */
function askToQuit(busy) {
  let timer = 0;
  return modal(QUIT_DIALOG, `
    <h3>Quit Termilly?</h3>
    <p class="dialog-sub">${quitLead(busy.length)}</p>
    ${quitListHtml(busy)}
    <div class="dialog-actions">
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn danger" data-ok autofocus>Quit (<span data-quit-count>${QUIT_SECONDS}</span>)</button>
    </div>`, (dialog, close) => {
    let left = QUIT_SECONDS;
    const count = /** @type {HTMLElement} */ (dialog.querySelector('[data-quit-count]'));
    timer = window.setInterval(() => {
      left -= 1;
      count.textContent = String(left);
      if (left <= 0) close(true);
    }, SECOND_MS);
    // Show goes to that terminal instead of quitting, so its work can be finished or saved first.
    for (const show of /** @type {NodeListOf<HTMLElement>} */ (dialog.querySelectorAll('[data-show]'))) {
      show.addEventListener('click', () => close(show.dataset.show ?? false));
    }
    return { submit: () => close(true) };
  }).then(result => {
    clearInterval(timer);
    return result ?? false;
  });
}

/** @param {string} answer */
function answer(answer) {
  if (answer === QUIT_ANSWER.quit) {
    showClosing('Saving your workspaces');
    saveNow(); // don't lose a change made in the last moments
  }
  send(PAGE.quitAnswer, { answer });
}

onHost(HOST.quitAsk, async () => {
  const busy = busyTerminals();
  if (!state.settings.interface.confirmQuit || state.settings.session.backgroundShells || !busy.length) {
    answer(QUIT_ANSWER.quit);
    return;
  }
  answer(QUIT_ANSWER.asking);
  playQuitSound();
  const picked = await askToQuit(busy);
  answer(picked === true ? QUIT_ANSWER.quit : QUIT_ANSWER.stay);
  if (typeof picked === 'string') focusTab(state.tabs.get(picked));
});
