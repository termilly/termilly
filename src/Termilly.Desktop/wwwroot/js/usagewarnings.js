// @ts-check
// The Usage window's Warnings: what was told of the limits last, and which of it is told (js/limitalerts.js).

import { state, getSetting } from './store.js';
import { escapeHtml, formatWhen } from './ui.js';
import { boundClick } from './settings/bound.js';
import { setSetting } from './preferences.js';
import { LIMIT_SETTING } from './limitalerts.js';
import { figureHtml, groupHtml } from './usageparts.js';

const TITLE = 'Warnings';
const SHOW = 'data-us-show-limits';

/** The switches, in order. @type {[string, string][]} */
export const LIMIT_SWITCHES = [[LIMIT_SETTING.high, 'At 80% of a limit'], [LIMIT_SETTING.nearlyFull, 'At 95% of a limit'], [LIMIT_SETTING.reset, 'When a limit resets']];

/** @param {{ title: string, detail: string, warn: boolean, at: number }} n */
const cardHtml = n => `<div class="us-card"><i class="${n.warn ? 'warn' : ''}"></i><div><b>${escapeHtml(n.title)}<time>${escapeHtml(formatWhen(n.at))}</time></b><span>${escapeHtml(n.detail)}</span>${n.warn ? `<button class="btn small" ${SHOW}>Show usage</button>` : ''}</div></div>`;
/** @param {[string, string]} row */
const switchHtml = ([key, label]) => `<div class="us-switch"><span>${label}</span><button class="switch" role="switch" data-setting="${key}" aria-label="${label}" aria-checked="${!!getSetting(key)}"><span></span></button></div>`;

/** @param {() => void} showLimits goes to the Limits topic @returns {import('./usageparts.js').Topic} */
export const warningsTopic = showLimits => ({
  id: 'warnings', name: TITLE,
  hint: () => ({ text: '' }),
  html: () => figureHtml(TITLE, state.usage.news.map(cardHtml).join('') + groupHtml('Tell me') + LIMIT_SWITCHES.map(switchHtml).join(''),
    'In the notification center and on the phone. Each one can be turned off.'),
  click(target) {
    if (!target.closest(`[${SHOW}]`)) return boundClick(target, setSetting);
    showLimits();
    return true;
  },
});
