// @ts-check
// The window status bar's counts (js/windowbar.js). Working: every terminal the sidebar shows with a spinner, on this
// computer and on the paired ones. Need you: what the notification center's bell counts, agents' questions included.

import { state, activityOf, ACTIVITY } from './store.js';
import { remoteActivities } from './remotepc.js';
import { needsCount } from './inbox.js';

/** The activities drawn as a spinner (a percentage's ring too). */
const SPINNING = new Set([ACTIVITY.spin, ACTIVITY.percent]);

/** @param {string | null | undefined} kind */
const spins = kind => SPINNING.has(/** @type {any} */ (kind ?? ''));

/**
 * How many terminals work: here, each one with a spinner; a paired computer's, as it reports them. A stand-in here for
 * one of its terminals (virtual) is counted there, not twice.
 * @param {Iterable<Tab>} tabs
 * @param {Iterable<string | null | undefined>} remote the paired computers' terminals' activities
 */
const workingCount = (tabs, remote) => [...tabs].filter(t => !t.virtual && spins(activityOf(t)?.kind)).length + [...remote].filter(spins).length;

/** The bar's two counts now. */
export const windowCounts = () => ({ working: workingCount(state.tabs.values(), remoteActivities()), needs: needsCount() });
