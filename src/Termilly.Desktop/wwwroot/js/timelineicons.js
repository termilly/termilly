// @ts-check
// An icon for each thing that happens in a chat (js/focustimeline.js), on the pixel grid at 16px, and what it's called.

import { ICONS } from './ui.js';
import { NEWS } from './agenticrules.js';
import { WORKING } from './timelinejobs.js';

const icon = (/** @type {string} */ shapes) => `<svg viewBox="0 0 16 16">${shapes}</svg>`;

/** The chat's answer; an agent's is only done. */
export const ANSWERED = 'answered';
/** @type {Readonly<Record<string, readonly [string, string]>>} */
const LOOK = Object.freeze({
  [NEWS.prompt]: [ICONS.send, 'You asked'],
  [ANSWERED]: [ICONS.ask, 'Answered you'],
  [NEWS.start]: [ICONS.play, 'Started'],
  [NEWS.ask]: [icon('<path d="M2.5 2.5h11v8h-6l-3 3v-3h-2z"/><path d="M6.5 5.5v-1h3v2h-1v1.5"/><rect x="8" y="9" width="1" height="1" fill="currentColor" stroke="none"/>'), 'Asked you'],
  [NEWS.answer]: [icon('<path d="M6.5 4.5l-3 3 3 3M3.5 7.5h6a3 3 0 0 1 3 3v2"/>'), 'Got an answer'],
  [NEWS.commit]: [icon('<circle cx="8.5" cy="8.5" r="3"/><path d="M2.5 8.5h3M11.5 8.5h3"/>'), 'Committed'],
  [NEWS.done]: [icon('<path d="M3.5 8.5l3 3 6-6"/>'), 'Done'],
  [NEWS.merged]: [icon('<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="8.5" r="1.5"/><path d="M4.5 5v6M4.5 5c0 2 2 3.5 5.5 3.5"/>'), 'Merged'],
  [NEWS.closed]: [ICONS.cross, 'Closed'],
  [NEWS.error]: [ICONS.warning, 'Failed'],
  [NEWS.again]: [ICONS.play, 'Working again'],
  [NEWS.stopped]: [ICONS.stop, 'You stopped it'],
  [WORKING]: ['<i class="tl-spin"></i>', 'Working'],
});

/** What a kind of news is called. @param {string} kind */
export const activityName = kind => LOOK[kind]?.[1] ?? '';
/** @param {string} kind */
export const activityIcon = kind => `<span class="tl-icon ${kind}">${LOOK[kind]?.[0] ?? ''}</span>`;
