// @ts-check
// How a write in Settings › Teams is reported (js/teamnotes.js says the words): the usual note, or a failed one.

import { showToast, TOAST } from './toasts.js';

export const TEAM_TOASTS = Object.freeze({
  done: (/** @type {string} */ text) => { showToast({ text }); },
  failed: (/** @type {string} */ text) => { showToast({ text, state: TOAST.failed }); },
});
