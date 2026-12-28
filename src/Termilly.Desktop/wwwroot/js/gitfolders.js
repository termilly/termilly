// @ts-check
// The Git window's files under their folders: Changes says a folder once, over its files (js/gitlist.js), and a diff's
// head has the file's name before its folder (js/gitdiffview.js, js/gitconflictview.js).

import { escapeHtml } from './ui.js';

/** @param {string} path @returns {{ dir: string, name: string }} the top folder's dir is '' */
export function splitPath(path) {
  const slash = path.lastIndexOf('/');
  return { dir: path.slice(0, Math.max(slash, 0)), name: path.slice(slash + 1) };
}

/**
 * Files with each folder's together, in git's order otherwise. The top folder's own come first: after another
 * folder's they'd look like its files.
 * @template {{ path: string }} F
 * @param {F[]} files
 * @returns {F[]}
 */
export function byFolder(files) {
  /** @type {Map<string, F[]>} */
  const folders = new Map([['', []]]);
  for (const f of files) {
    const { dir } = splitPath(f.path);
    const there = folders.get(dir);
    if (there) there.push(f); else folders.set(dir, [f]);
  }
  return [...folders.values()].flat();
}

/**
 * Whether a file's row is the first of its folder, which is then said over it; the top folder isn't.
 * @param {{ path: string }} file
 * @param {{ kind: string, path?: string } | undefined} before the row over it: a file, or its section's heading
 */
export function startsFolder(file, before) {
  const { dir } = splitPath(file.path);
  return !!dir && (before?.path === undefined || splitPath(before.path).dir !== dir);
}

/** A folder's line over its files: not a row, the arrows and clicks pass it. @param {string} dir */
export const folderHtml = dir => `<div class="gw-folder" title="${escapeHtml(dir)}"><bdi>${escapeHtml(dir)}</bdi></div>`;

/** What a renamed file's row and head say of where it was. @param {string} oldPath */
export const fromText = oldPath => `from ${oldPath}`;

/** A diff's file: its name, then its folder, and where it was before a rename. @param {string} path @param {string | null} [oldPath] */
export function diffPathHtml(path, oldPath) {
  const { dir, name } = splitPath(path);
  const where = [dir, oldPath && fromText(oldPath)].filter(Boolean).join(', ');
  return `<span class="gw-diff-path" title="${escapeHtml(path)}"><b>${escapeHtml(name)}</b>${where ? `<span class="gw-dir"><bdi>${escapeHtml(where)}</bdi></span>` : ''}</span>`;
}
