// @ts-check
// What a workspace's balloon in Agentic shows, and a terminal opened in it (research/mockups/agentic-balloon-history):
// ticked in the balloon's menu, for every workspace or for one alone. A question always shows.

import { state, emit, persist, EVENTS } from './store.js';
import { SEPARATOR } from './popups.js';

/** Each part, as it's saved. */
export const PART = Object.freeze({
  icon: 'icon', now: 'now', subs: 'subs', closed: 'closed', line: 'line', branch: 'branch', files: 'files', last: 'last',
  tree: 'tree', history: 'history', talk: 'talk', asks: 'asks', changed: 'changed', took: 'took', times: 'times',
});
/** @type {ReadonlyArray<[string, string]>} */
const IN_BALLOON = [
  [PART.icon, 'Workspace icon'], [PART.now, 'What it’s doing'], [PART.subs, 'Sub terminals'], [PART.closed, 'Closed terminals'],
  [PART.line, 'Time line'], [PART.branch, 'Branch'], [PART.files, 'Changed files'], [PART.last, 'Last activity'],
];
/** @type {ReadonlyArray<[string, string]>} */
const IN_TERMINAL = [
  [PART.tree, 'Worktree'], [PART.history, 'History'], [PART.talk, 'Prompts and replies'], [PART.asks, 'Questions and answers'],
  [PART.changed, 'Files it changed'], [PART.took, 'Time it took'], [PART.times, 'Times'],
];
/** Hidden until ticked; the rest shows at first. @type {readonly string[]} */
const HIDDEN_AT_FIRST = [PART.branch, PART.files, PART.last, PART.talk, PART.changed, PART.times];

/** The ticks the user changed, by part: a workspace's own, else those for all. @param {Workspace} ws */
const changedFor = ws => ws.agenticParts ?? state.sidebar.agenticParts ?? {};

/** @param {Workspace} ws @param {string} part */
export const shows = (ws, part) => changedFor(ws)[part] ?? !HIDDEN_AT_FIRST.includes(part);

function changed() {
  persist();
  emit(EVENTS.sidebar);
}

/** @param {Workspace} ws @param {string} part */
function toggle(ws, part) {
  const parts = { ...changedFor(ws), [part]: !shows(ws, part) };
  if (ws.agenticParts) ws.agenticParts = parts; else state.sidebar.agenticParts = parts;
  changed();
}

/** From here on a workspace has ticks of its own, or again those for all. @param {Workspace} ws */
function toggleOwn(ws) {
  ws.agenticParts = ws.agenticParts ? undefined : { ...changedFor(ws) };
  changed();
}

/** The ticks, for a workspace's menu. @param {Workspace} ws @returns {import('./popups.js').MenuEntry[]} */
export function partMenuItems(ws) {
  const ticks = (/** @type {ReadonlyArray<[string, string]>} */ parts) => parts.map(([part, label]) => ({ label, checked: shows(ws, part), action: () => toggle(ws, part) }));
  return [
    { label: 'Show in balloons', heading: true }, ...ticks(IN_BALLOON),
    { label: 'Show in terminals', heading: true }, ...ticks(IN_TERMINAL),
    SEPARATOR, { label: 'Only in this workspace', checked: !!ws.agenticParts, action: () => toggleOwn(ws) },
  ];
}
