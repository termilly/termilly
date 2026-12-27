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
 * What steps changed, from the edits among them that worked: how many files and the lines added and removed.
 * @param {CompactLine[]} lines
 * @returns {{ files: number, added: number, removed: number }}
 */
export function turnChanges(lines) {
  const files = new Set();
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.kind !== COMPACT_KIND.tool || line.failed || isUnfinished(line) || (line.verb !== COMPACT_VERB.edit && line.verb !== COMPACT_VERB.write)) continue;
    files.add(line.text);
    const counts = CHANGES.exec(line.detail ?? '');
    if (counts) {
      added += Number(counts[1] ?? 0);
      removed += Number(counts[2] ?? 0);
    }
    const created = /(\d+) lines?$/.exec(line.detail ?? '');
    if (line.verb === COMPACT_VERB.write && created) added += Number(created[1]);
  }
  return { files: files.size, added, removed };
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
