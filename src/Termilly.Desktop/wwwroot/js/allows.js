// @ts-check
// Whether a terminal's agent runs every command without asking ("Allow everything"). Apart from js/alloweverything.js,
// which turns it on and answers prompts, so the sounds and notifications can ask without importing all that.

import { allowsEverything as ownFlag } from './allowallbutton.js';
import { memberAllowsEverything } from './teamstate.js';

/**
 * Its own flag, or its team run's.
 * @param {Tab} tab
 */
export const allowsEverything = tab => ownFlag(tab) || memberAllowsEverything(tab.team);
