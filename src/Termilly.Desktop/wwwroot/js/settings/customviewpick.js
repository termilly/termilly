// @ts-check
// Settings › Appearance › Agents: the Custom view's designer. A tab for all agents and one for each agent installed
// here that has a Chat view; under it the kinds of line to tick, and beside them a turn drawn as the view would
// (customviewsample.js). An agent's tab follows All agents until it is set apart (js/customview.js).

import { state, GROUPS, installedAgents } from '../store.js';
import { AGENTS } from '../agentkinds.js';
import { ICONS, badgeHtml, BADGE_SIZE } from '../ui.js';
import { updateSettings } from '../preferences.js';
import { SETTING_VALUES } from '../constants.js';
import { find, targetOf, setHtmlIfChanged } from '../dom.js';
import { linesHtml } from '../compactlines.js';
import { styleNow, groupsNow } from '../agentview.js';
import { isGrouped, GROUPED_CLASS } from '../compactgroups.js';
import { applyChatPalette } from './agentstyles.js';
import { PICK, UNDER, PRESETS, ALL_AGENTS, picksFor, isApart, setApart, withPick, withPicks } from '../customview.js';
import { SAMPLE_TURN } from './customviewsample.js';

const { agentView, viewUnder } = SETTING_VALUES;

/** The designer's parts, as it finds them again. */
const PART = Object.freeze({
  root: '.vd', tab: '[data-vd-tab]', same: '.vd-same', follow: '[data-vd-follow]', split: '.vd-split', pick: '[data-vd-pick]',
  under: '[data-vd-under]', from: '[data-vd-from]', view: '.vd-preview .compact-view', feed: '.vd-preview .cv-feed',
});
/** The classes it sets: the tab that shows, an agent with its own picks, and picks that follow All agents. */
const CLASS = Object.freeze({ on: 'on', own: 'own', follows: 'follows' });
const FOLLOW_LABEL = 'Same as All agents';

/** The ticks, in their groups. The first two always show, so their boxes can't be changed. */
const GROUPS_OF_PICKS = Object.freeze([
  { name: 'Said', picks: [[null, 'Your prompts'], [null, 'Final answer'], [PICK.words, 'What it says on the way'], [PICK.thinking, 'Thinking']] },
  { name: 'Steps', picks: [[PICK.read, 'Reads'], [PICK.search, 'Searches'], [PICK.edit, 'Edits'], [PICK.run, 'Commands and tests'], [PICK.other, 'Other tools']] },
  { name: 'Around', picks: [[PICK.time, 'Times'], [PICK.end, 'Turn summary']] },
]);
const UNDER_CHOICES = Object.freeze([[viewUnder.none, 'Nothing'], [viewUnder.failed, 'Failed only'], [viewUnder.everything, 'Everything']]);

/** The tab that shows: ALL_AGENTS, or an agent's kind. Each time Settings is drawn it is the one last looked at. */
let shownTab = ALL_AGENTS;

/** The agents with a tab: installed here, with a Chat view to show. */
const agentTabs = () => installedAgents().filter(kind => AGENTS[kind].compact);

/** @param {string | null} pick @param {string} label */
const tickHtml = (pick, label) => `<label class="vd-item"${pick ? '' : ' title="Always shown"'}>`
  + `<input type="checkbox"${pick ? ` data-vd-pick="${pick}"` : ' checked disabled'}><span class="check">${ICONS.tick}</span><span>${label}</span></label>`;

const listHtml = () => `<div class="vd-list">${GROUPS_OF_PICKS.map(g => `<div class="vd-group">${g.name}</div>${g.picks.map(([pick, label]) => tickHtml(pick, /** @type {string} */ (label))).join('')}`).join('')}
  <div class="vd-group">Under a step</div><span class="seg vd-under">${UNDER_CHOICES.map(([value, label]) => `<button data-vd-under="${value}">${label}</button>`).join('')}</span></div>`;

const tabsHtml = () => `<div class="seg vd-tabs"><button data-vd-tab="${ALL_AGENTS}">All agents</button>${agentTabs().map(kind =>
  `<button data-vd-tab="${kind}">${badgeHtml({ icon: AGENTS[kind].icon }, BADGE_SIZE.small, AGENTS[kind].name)}${AGENTS[kind].name}<i class="vd-own" title="Has its own picks"></i></button>`).join('')}</div>`;

const previewHtml = () => `<div class="vd-side"><span class="vd-from"><span>Start from</span>${PRESETS.map(p => `<button class="link-btn" data-vd-from="${p.id}">${p.label}</button>`).join('')}</span>
  <div class="vd-preview"><div class="compact-view"><div class="cv-feed-wrap"><div class="cv-feed"></div></div></div></div></div>`;

/** The designer's markup; customViewSync fills it in. */
export const customViewHtml = () => `<div class="vd">${agentTabs().length ? tabsHtml() : ''}
  <div class="vd-same" hidden><span>${FOLLOW_LABEL}</span><button class="switch" role="switch" data-vd-follow aria-label="${FOLLOW_LABEL}"><span></span></button></div>
  <div class="vd-split">${listHtml()}${previewHtml()}</div></div>`;

/** The tab that shows, All agents when its agent has gone. */
const tabNow = () => (shownTab === ALL_AGENTS || agentTabs().includes(shownTab) ? shownTab : ALL_AGENTS);

/**
 * Shows the picks of the tab that shows: the ticks, what's under a step, whether the agent follows All agents, and
 * the sample turn drawn with them.
 * @param {HTMLElement} root the designer
 */
function show(root) {
  const custom = state.settings.agents.customView;
  const tab = tabNow();
  const agent = tab === ALL_AGENTS ? null : tab;
  const picks = picksFor(custom, agent);
  const follows = !!agent && !isApart(custom, agent);
  for (const button of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(PART.tab))) {
    button.classList.toggle(CLASS.on, button.dataset.vdTab === tab);
    button.classList.toggle(CLASS.own, isApart(custom, button.dataset.vdTab ?? ''));
  }
  find(root, PART.same).hidden = !agent;
  find(root, PART.follow).setAttribute('aria-checked', String(follows));
  find(root, PART.split).classList.toggle(CLASS.follows, follows);
  for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(PART.pick))) {
    box.checked = picks[/** @type {import('../customview.js').Pick} */ (box.dataset.vdPick)];
    box.disabled = follows;
  }
  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (root.querySelectorAll(PART.under))) button.classList.toggle(CLASS.on, button.dataset.vdUnder === picks.under);
  // Not by the keyboard either, while the agent follows All agents.
  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (root.querySelectorAll(`${PART.under}, ${PART.from}`))) button.disabled = follows;
  const preview = find(root, PART.view);
  Object.assign(preview.dataset, { style: styleNow(), under: picks.under });
  applyChatPalette(preview, styleNow(), state.settings.agents.chatColors);
  // Its groups are open: the preview shows each step picked, and what's under it.
  const how = { amount: agentView.custom, picks, style: styleNow(), groups: groupsNow(), openAll: true };
  preview.classList.toggle(GROUPED_CLASS, isGrouped(how));
  setHtmlIfChanged(find(root, PART.feed), `<div class="cv-lines">${linesHtml([...SAMPLE_TURN], undefined, how)}</div>`);
}

/**
 * Shows the settings in the designer, where the page has one.
 * @param {HTMLElement} body
 */
export function customViewSync(body) {
  const root = /** @type {HTMLElement | null} */ (body.querySelector(PART.root));
  if (root) show(root);
}

/** @param {CustomView} custom */
const save = custom => updateSettings(GROUPS.agents, { customView: custom });

/**
 * A click in the designer: another tab, an agent set apart or back with the others, what shows under a step, or the
 * ticks filled in from a view. True when it was in the designer.
 * @param {MouseEvent} e
 */
export function customViewClick(e) {
  const root = /** @type {HTMLElement | null} */ (targetOf(e).closest?.(PART.root));
  if (!root) return false;
  /** @param {string} part */
  const hit = part => /** @type {HTMLElement | null} */ (targetOf(e).closest(part));
  const custom = state.settings.agents.customView;
  const tab = tabNow();
  const [tabButton, under, from] = [hit(PART.tab), hit(PART.under), hit(PART.from)];
  if (tabButton) {
    shownTab = tabButton.dataset.vdTab ?? ALL_AGENTS;
    show(root);
  } else if (hit(PART.follow)) {
    save(setApart(custom, tab, !isApart(custom, tab)));
  } else if (under) {
    save(withPick(custom, tab, UNDER, under.dataset.vdUnder ?? viewUnder.default));
  } else if (from) {
    save(withPicks(custom, tab, /** @type {typeof PRESETS[number]} */ (PRESETS.find(p => p.id === from.dataset.vdFrom)).picks));
  }
  return true;
}

/**
 * A tick changed: its kind of line shows or not. True when it was one of the designer's.
 * @param {Event} e
 */
export function customViewChange(e) {
  const box = /** @type {HTMLInputElement | null} */ (targetOf(e).closest?.(PART.pick));
  if (!box) return false;
  save(withPick(state.settings.agents.customView, tabNow(), /** @type {import('../customview.js').Pick} */ (box.dataset.vdPick), box.checked));
  return true;
}
