// @ts-check
// The palette's command that starts a team run (js/main.js lists it with the others).

import { emit, EVENTS } from './store.js';

/** Asks for the start page in the workspace in front; after the palette has closed. */
export const START_RUN_COMMAND = Object.freeze({
  label: 'Start a team run', keywords: 'agent team run goal implement', run: () => setTimeout(() => emit(EVENTS.startRun)),
});
