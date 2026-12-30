// @ts-check
// The branches and GitHub page of the repository a folder is in, as the host reads them (GitNames.cs), for the mentions
// of them in a chat (js/gitmentions.js).

import { PAGE } from './protocol.js';
import { request } from './host.js';

/** @typedef {import('./gitmentions.js').GitNames} GitNames */

/** So long an answer serves: a chat asks for many lines at once, and a branch just made is named soon after. */
const KNOWN_FOR_MS = 2000;
/** @type {Map<string, { at: number, names: Promise<GitNames | null> }>} */
const known = new Map();

/**
 * @param {string} folder
 * @returns {Promise<GitNames | null>} null when git couldn't say
 */
export function gitNames(folder) {
  const now = Date.now(), have = known.get(folder);
  if (have && now - have.at < KNOWN_FOR_MS) return have.names;
  const names = request(PAGE.gitviewNames, { folder }).then(m => (m.error ? null : /** @type {GitNames | null} */ (m.data ?? null)));
  known.set(folder, { at: now, names });
  return names;
}
