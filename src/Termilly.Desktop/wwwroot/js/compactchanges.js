// @ts-check
// What a Chat's steps changed (js/compactlines.js, js/compactgroups.js): the files, and the lines added and removed, as
// numbers and as coloured counts. Pure: lines in, numbers or HTML out.

import { escapeHtml } from './ui.js';
import { COMPACT_KIND, COMPACT_VERB } from './constants.js';

/** @typedef {import('./compactsteps.js').CompactLine} CompactLine */

/** A patch's counts as the host writes them: "+9 -2", "+4", "-3". */
const CHANGES = /^(?:\+(\d+))?\s*(?:-(\d+))?$/;

/** Whether a step has no result: it runs, waits for an OK, or its turn was stopped. @param {CompactLine} line */
export const isUnfinished = line => line.done === false;

/**
 * The files steps changed, each once, from the edits among them that worked, with the lines added to and removed from it.
 * @param {CompactLine[]} lines
 * @returns {{ path: string, added: number, removed: number }[]}
 */
export function changedFiles(lines) {
  /** @type {Map<string, { path: string, added: number, removed: number }>} */
  const files = new Map();
  for (const line of lines) {
    if (line.kind !== COMPACT_KIND.tool || line.failed || isUnfinished(line) || (line.verb !== COMPACT_VERB.edit && line.verb !== COMPACT_VERB.write)) continue;
    const file = files.get(line.text) ?? { path: line.text, added: 0, removed: 0 };
    files.set(line.text, file);
    const counts = CHANGES.exec(line.detail ?? '');
    if (counts) {
      file.added += Number(counts[1] ?? 0);
      file.removed += Number(counts[2] ?? 0);
    }
    const created = /(\d+) lines?$/.exec(line.detail ?? '');
    if (line.verb === COMPACT_VERB.write && created) file.added += Number(created[1]);
  }
  return [...files.values()];
}

/**
 * What steps changed: how many files and the lines added and removed.
 * @param {CompactLine[]} lines
 * @returns {{ files: number, added: number, removed: number }}
 */
export function turnChanges(lines) {
  const files = changedFiles(lines);
  return { files: files.length, added: files.reduce((sum, f) => sum + f.added, 0), removed: files.reduce((sum, f) => sum + f.removed, 0) };
}

/**
 * Lines added and removed, coloured, only the counts there are: "+11", not "+11 -0".
 * @param {{ added?: number | string, removed?: number | string }} counts
 */
export const countsHtml = ({ added, removed }) => [
  Number(added) ? `<span class="cv-add">+${added}</span>` : '', Number(removed) ? `<span class="cv-del">-${removed}</span>` : '',
].filter(Boolean).join(' ');

/**
 * A result, with a patch's counts coloured.
 * @param {string | null | undefined} detail
 */
export function detailHtml(detail) {
  if (!detail) return '';
  const counts = CHANGES.exec(detail);
  return counts && countsHtml({ added: counts[1], removed: counts[2] }) || escapeHtml(detail);
}
