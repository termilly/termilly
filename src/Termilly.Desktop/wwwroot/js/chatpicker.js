// @ts-check
// The agent, model and effort in the prompt box (research/mockups/copy-hand-over): the button names what runs here. In its
// picker the agent's own tab changes the model and effort of this chat, as the status bar's does; another agent's tab
// changes nothing here, it picks whom the work is handed to (js/handover.js), with the button that does it.

import { on, runningAgent, shownAgent, EVENTS } from './store.js';
import { showMenu, closeAll, SIDE } from './popups.js';
import { badgeHtml, escapeHtml } from './ui.js';
import { setHtmlIfChanged } from './dom.js';
import { agentKind } from './agentkinds.js';
import { effortLabel } from './agentmodels.js';
import { AGENT_BUTTON } from './compactcomposer.js';
import { isCompact } from './compact.js';
import { isAgentWorking } from './agentline.js';
import { pickerView } from './agentpickrules.js';
import { modelsOf, pickableAgents, pickerHeader, effortFooter, PICKER_CLASS } from './agentpicker.js';
import { modelPartsOf, shownModelName, shownEffortOf } from './modelpicker.js';
import { handOver, isHandingOver, isOwnChat } from './handover.js';
import { alongOf } from './chatalong.js';
import { WORDS, goLabel, alongText } from './handoverrules.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */

/** The terminals whose button is wired already. @type {WeakSet<HTMLElement>} */
const wired = new WeakSet();
const DOT = ' · ';

/** An agent's own model and effort. @param {string} agent @returns {AgentPick} */
const ownPick = agent => ({ agent, model: '', effort: '' });

/** The agents a chat's work can go to. @param {Tab} tab */
export const otherAgents = tab => (isOwnChat(tab) ? pickableAgents().filter(kind => kind !== runningAgent(tab)) : []);

/** @param {Tab} tab */
const buttonOf = tab => /** @type {HTMLButtonElement | null} */ (tab.view?.el.querySelector(AGENT_BUTTON) ?? null);

/** Shows what runs in a chat on its box's button. @param {Tab} tab */
function showButton(tab) {
  const button = buttonOf(tab);
  if (!button) return;
  const kind = tab.virtual ? null : shownAgent(tab);
  button.hidden = !kind;
  if (!kind) return;
  if (!wired.has(button)) {
    wired.add(button);
    button.addEventListener('click', () => void openChatPicker(tab, button));
  }
  const effort = effortLabel(shownEffortOf(tab, kind));
  setHtmlIfChanged(button, `${badgeHtml({ icon: agentKind(kind).icon })}<span class="cv-where-text">${escapeHtml(shownModelName(tab, kind))}`
    + `${effort ? `<span class="hb-effort">${DOT}${escapeHtml(effort)}</span>` : ''}</span>`);
}

for (const event of [EVENTS.chatDrawn, EVENTS.claudeUsage, EVENTS.agent]) on(event, (/** @type {Tab | undefined} */ tab) => { if (tab) showButton(tab); });

/** Opens the picker on another agent's tab, from the chat's menu. @param {Tab} tab @param {string} agent */
export function pickToHandTo(tab, agent) {
  const button = buttonOf(tab);
  // The Terminal view has no box: it opens under the title bar.
  const anchor = isCompact(tab) && button && !button.hidden ? button : tab.view?.header;
  if (anchor) void openChatPicker(tab, anchor, agent);
}

/**
 * What goes along, and the button that hands over.
 * @param {Tab} tab
 * @param {AgentPick} pick
 */
function handFooter(tab, pick) {
  const footer = document.createElement('div');
  footer.className = 'menu-footer hb-hand';
  const label = isAgentWorking(tab) ? WORDS.goAfter : goLabel(agentKind(pick.agent).short);
  footer.innerHTML = `<p>${escapeHtml(alongText(alongOf(tab)))}</p><button type="button" class="btn primary"${isHandingOver(tab) ?' disabled' : ''}>${escapeHtml(label)}</button>`;
  footer.querySelector('button')?.addEventListener('click', () => {
    closeAll();
    handOver(tab, pick);
  });
  return footer;
}

/**
 * Opens the picker.
 * @param {Tab} tab
 * @param {HTMLElement} anchor
 * @param {string} [first] the agent whose tab opens; the one here when not said
 */
async function openChatPicker(tab, anchor, first) {
  const here = runningAgent(tab);
  if (!here) return;
  const agents = [here, ...otherAgents(tab)];
  const [parts, ...lists] = await Promise.all([modelPartsOf(tab, here, older => draw(here, ownPick(here), older)), ...agents.map(modelsOf)]);
  if (!anchor.isConnected) return;
  const models = Object.fromEntries(agents.map((kind, i) => [kind, lists[i]]));

  /**
   * Draws the picker on one agent's tab; it stays open while another agent's model and effort are picked.
   * @param {string} shown
   * @param {AgentPick} pick
   * @param {boolean} [older] Claude Code's older models are unfolded
   */
  function draw(shown, pick, older = false) {
    const view = pickerView({ models, pick, shown });
    const own = shown === here;
    if (own) view.who.parts = [shownModelName(tab, shown), effortLabel(shownEffortOf(tab, shown))].filter(Boolean).join(DOT);
    const header = pickerHeader(view, '', { reset: () => {}, show: agent => draw(agent, ownPick(agent)) });
    const inTab = own ? parts?.(older) : null;
    const items = inTab?.items ?? view.rows.map(row => ({ label: row.label, picked: row.picked, action: () => { if (!own) draw(shown, row.pick); } }));
    const footer = document.createElement('div');
    const effort = own ? inTab?.footer : effortFooter(view.slider, level => draw(shown, { ...pick, effort: level }));
    footer.append(...(effort ? [effort] : []), ...(own ? [] : [handFooter(tab, pick)]));
    showMenu(items, anchor, { side: anchor === tab.view?.header ? SIDE.below : SIDE.above, className: PICKER_CLASS, header, footer });
  }
  draw(first && agents.includes(first) ? first : here, ownPick(first && agents.includes(first) ? first : here));
}
