// @ts-check
// Links in To do's tasks (js/todotext.js draws them): which paths in a text are real is the host's to say, asked once for
// each text and drawn when it's known, and a click opens what a link leads to. A path is found from the list's folder.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, isRemote, wsById } from './store.js';
import { resolveIn, realPathsBy, openPathFrom } from './changes.js';
import { findLinks } from './pathlinks.js';
import { findSpacedPaths } from './spacedpaths.js';
import { linesOf } from './util.js';
import { LIST_KIND } from './todo.js';
import { folderOfList } from './todoactions.js';
import { LINK } from './todotext.js';

/** @typedef {import('./todo.js').ListRef} ListRef */
/** @typedef {import('./todotext.js').Span} Span */

/** A file made or deleted since shows as a link, or stops, once this is over and the task is drawn. */
const KNOWN_FOR_MS = 60_000;
/** More texts remembered than this, and they're asked again. */
const MAX_KNOWN = 2000;

/** @type {Map<string, { at: number, paths: Span[] }>} by the folder and the text */
const known = new Map();

/**
 * Where a list's paths are found from. Those of a terminal on another computer are there: none of them is a link.
 * @param {ListRef} ref
 */
function placeOf(ref) {
  const tab = ref.kind === LIST_KIND.terminal ? state.tabs.get(ref.id) ?? null : null;
  const ws = tab ? wsById(tab.wsId) : wsById(ref.id);
  return { id: tab?.id ?? '', cwd: folderOfList(ref), wsCwd: ws?.cwd ?? null, remote: !!tab && isRemote(tab) };
}

/**
 * @param {ReturnType<typeof placeOf>} place
 * @param {string} text
 * @returns {Promise<Span[]>}
 */
const findPaths = async (place, text) => (await Promise.all(linesOf(text).map(async ({ line, from }) =>
  (await realPathsBy(t => resolveIn(place, t), line)).map(p => ({ start: from + p.start, end: from + p.end, text: p.text }))))).flat();

/**
 * The paths in a task's text that lead somewhere, as far as is known.
 * @param {ListRef} ref
 * @param {string} text
 * @param {() => void} redraw once that changes
 * @returns {Span[]}
 */
export function pathsIn(ref, text, redraw) {
  if (!linesOf(text).some(({ line }) => findLinks(line).length || findSpacedPaths(line).length)) return [];
  const place = placeOf(ref);
  if (place.remote) return [];
  const key = `${place.cwd}\n${place.wsCwd}\n${text}`;
  const have = known.get(key);
  if (have && Date.now() - have.at < KNOWN_FOR_MS) return have.paths;
  if (known.size >= MAX_KNOWN) known.clear();
  const before = have?.paths ?? [];
  known.set(key, { at: Date.now(), paths: before });
  findPaths(place, text).then(paths => {
    known.set(key, { at: Date.now(), paths });
    if (JSON.stringify(paths) !== JSON.stringify(before)) redraw();
  });
  return before;
}

/**
 * Opens a web address or a path clicked in a task; a file's mention is the panel's, which shows pictures itself.
 * @param {ListRef} ref
 * @param {HTMLElement} link
 */
export function openTaskLink(ref, link) {
  const to = link.dataset.to ?? '';
  if (link.dataset.link === LINK.web) send(PAGE.openUrl, { url: to });
  else if (link.dataset.link === LINK.path) openPathFrom(placeOf(ref), to);
}
