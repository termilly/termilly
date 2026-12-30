// @ts-check
// Focus (js/focuslayer.js), rules only: which terminal it shows, which terminals are its family, and where it goes from
// one that closes.

import { families } from './workerrules.js';

/**
 * The terminal that started this one: a worker's starter, the one whose agent opened it, or the one whose chat sent it
 * its prompt (js/sentprompts.js).
 * @param {{ worker?: { parent: string } | null, openedBy?: string | null, startedFrom?: { parent: string } | null }} t
 */
export const starterOf = t => t.worker?.parent ?? t.openedBy ?? t.startedFrom?.parent ?? null;

/**
 * The terminals nobody here started, each with all it started, and those started, under it. One in a window of its own
 * stands for none: going to it goes to that window, so what it started stands on its own.
 * @template {{ id: string, detached?: unknown, worker?: { parent: string } | null, openedBy?: string | null, startedFrom?: { parent: string } | null }} T
 * @param {T[]} tabs
 */
export function startedFamilies(tabs) {
  const away = new Set(tabs.filter(t => t.detached).map(t => t.id));
  return families(tabs, t => (away.has(starterOf(t) ?? '') ? null : starterOf(t))).map(f => ({ tab: f.tab, children: f.workers }));
}

/**
 * The family a terminal is in, with the one it all started from first; none when it started nothing and nobody started it.
 * @template {{ id: string, detached?: unknown, worker?: { parent: string } | null, openedBy?: string | null, startedFrom?: { parent: string } | null }} T
 * @param {T[]} tabs
 * @param {string | null | undefined} id
 * @returns {T[]}
 */
export function familyOf(tabs, id) {
  const family = startedFamilies(tabs).find(f => f.tab.id === id || f.children.some(c => c.id === id));
  return family?.children.length ? [family.tab, ...family.children] : [];
}

/**
 * The family Agentic shows the agents and events of: the focused terminal's, else the first.
 * @template {{ id: string, detached?: unknown, worker?: { parent: string } | null, openedBy?: string | null, startedFrom?: { parent: string } | null }} T
 * @param {T[]} tabs
 * @param {string | null | undefined} id
 */
export const familyInFront = (tabs, id) => frontOf(startedFamilies(tabs), id);

/**
 * The same, of families already sorted out.
 * @template {{ id: string }} T
 * @param {{ tab: T, children: T[] }[]} families
 * @param {string | null | undefined} id
 */
export const frontOf = (families, id) => families.find(f => f.tab.id === id || f.children.some(c => c.id === id)) ?? families[0] ?? null;

/**
 * The terminal Focus shows: the workspace's focused one, else its first that's in the layout.
 * @template {{ id: string, detached?: unknown, setAside?: number }} T
 * @param {T[]} tabs
 * @param {string | null} focusId
 * @returns {T | null}
 */
export function shownInFocus(tabs, focusId) {
  const here = tabs.filter(t => !t.detached && !t.setAside);
  return here.find(t => t.id === focusId) ?? here[0] ?? null;
}

/**
 * Where the focus goes from a terminal that closes or hides in Focus: to the one that started it, while that's there.
 * @template {{ id: string, detached?: unknown, worker?: { parent: string } | null, openedBy?: string | null, startedFrom?: { parent: string } | null }} T
 * @param {T[]} tabs
 * @param {T} from
 * @returns {string | null}
 */
export const backFrom = (tabs, from) => tabs.find(t => t.id === starterOf(from) && !t.detached)?.id ?? null;
