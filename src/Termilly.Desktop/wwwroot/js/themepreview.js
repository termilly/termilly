// @ts-check
// A theme's small window, in its colours: its sidebar and a terminal with a few lines of output. Settings' theme cards
// and the Quick bar's theme picker show it (css/base.css .tc-win).

import { cssColor } from './ui.js';

/** How long each line of "output" is in the small terminal, in percent. */
const INK_WIDTHS = [70, 45, 58];

/** @param {import('./themes.js').Theme['preview']} p */
export const themeWindowHtml = p => `<span class="tc-win" style="--p-bg:${cssColor(p.bg)};--p-side:${cssColor(p.side)};--p-line:${cssColor(p.line)};--p-text:${cssColor(p.text)};--p-accent:${cssColor(p.accent)};--p-term:${cssColor(p.term)}">
    <span class="tc-side"><i></i><i class="on"></i><i></i></span>
    <span class="tc-term">${p.ink.map((c, i) => `<i style="background:${cssColor(c)};width:${INK_WIDTHS[i]}%"></i>`).join('')}</span>
  </span>`;
