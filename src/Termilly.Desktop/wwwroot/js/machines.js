// @ts-check
// What kind each computer is: desktop, laptop, server or cloud (DeviceKinds.cs), for its icon in the sidebar's tree of
// computers. This one's is found by the host; a paired one sends its own in its state (js/phone.js snapshot's device),
// and the last it sent is kept for while it's offline. Any can be picked by hand instead, when what was found is wrong
// (a mini PC that says nothing, a laptop on a dock).

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, persist, emit, EVENTS } from './store.js';
import { DEVICE_KIND } from './constants.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */

/** This computer's id among the computers (the paired ones go by theirs). */
export const THIS_PC = 'local';

/**
 * Each kind's icon, on the 16px grid with lines on half pixels: sharp at 16px.
 * @type {Readonly<Record<string, string>>}
 */
const ICON = Object.freeze({
  [DEVICE_KIND.desktop]: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="9" rx="1.5"/><path d="M5.5 14.5h5M8.5 11.5v3"/></svg>',
  [DEVICE_KIND.laptop]: '<svg viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="7" rx="1"/><path d="M1.5 12.5h13"/></svg>',
  [DEVICE_KIND.server]: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="4" rx="1"/><rect x="2.5" y="9.5" width="11" height="4" rx="1"/><path d="M4.5 4.5h1M4.5 11.5h1"/></svg>',
  [DEVICE_KIND.cloud]: '<svg viewBox="0 0 16 16"><path d="M4.5 12.5h7a2.5 2.5 0 0 0 .4-5 3.5 3.5 0 0 0-6.8-.9 3 3 0 0 0-.6 5.9z"/></svg>',
  [DEVICE_KIND.unknown]: '<svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="8" rx="1"/><path d="M5.5 13.5h5"/></svg>',
});
/**
 * Each kind as the menu names it.
 * @type {Readonly<Record<string, string>>}
 */
const NAME = Object.freeze({
  [DEVICE_KIND.desktop]: 'Desktop', [DEVICE_KIND.laptop]: 'Laptop', [DEVICE_KIND.server]: 'Server',
  [DEVICE_KIND.cloud]: 'Cloud', [DEVICE_KIND.unknown]: 'Computer',
});

/** What the host found this computer to be. @type {string} */
let found = DEVICE_KIND.unknown;

/** @param {unknown} kind @returns {kind is string} */
const isKind = kind => typeof kind === 'string' && DEVICE_KIND.all.includes(kind);

/**
 * What a computer said it is: this one, what the host found; a paired one, what it sent last (kept while it's away).
 * @param {string} id
 * @param {unknown} [said] what its state says now
 */
function saidOf(id, said) {
  if (id === THIS_PC) return found;
  if (isKind(said) && state.machines.seen[id] !== said) {
    state.machines.seen[id] = said;
    persist();
  }
  return state.machines.seen[id] ?? DEVICE_KIND.unknown;
}

/**
 * The kind a computer is shown as: picked by hand, or what it said.
 * @param {string} id
 * @param {unknown} [said]
 */
export function kindOf(id, said) {
  const auto = saidOf(id, said);
  const picked = state.machines.picks[id];
  return isKind(picked) ? picked : auto;
}

/** This computer's kind, as the computers paired with it show it. */
export const thisKind = () => kindOf(THIS_PC);

/** @param {string} kind */
export const machineIcon = kind => ICON[kind] ?? ICON[DEVICE_KIND.unknown];

/** @param {string} id @param {string | null} kind none: back to what it said */
function pick(id, kind) {
  if (kind) state.machines.picks[id] = kind;
  else delete state.machines.picks[id];
  persist();
  emit(EVENTS.machines);
}

/**
 * Show as: the kinds to pick for a computer's icon, and Automatic (what it said).
 * @param {string} id
 * @param {unknown} [said]
 * @returns {MenuEntry}
 */
export function kindMenu(id, said) {
  const picked = state.machines.picks[id];
  const auto = saidOf(id, said);
  return {
    label: 'Show as', icon: machineIcon(kindOf(id, said)), submenu: () => [
      { label: `Automatic (${NAME[auto]})`, picked: !isKind(picked), action: () => pick(id, null) },
      ...DEVICE_KIND.all.map(kind => ({ label: NAME[kind], icon: ICON[kind], picked: picked === kind, action: () => pick(id, kind) })),
    ],
  };
}

onHost(HOST.deviceKind, m => {
  if (!isKind(m.kind)) return;
  found = m.kind;
  emit(EVENTS.machines);
});
send(PAGE.deviceAsk);
