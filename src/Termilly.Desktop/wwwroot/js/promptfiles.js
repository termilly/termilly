// @ts-check
// The files a chat's prompts name, for Attachments beside it (js/focusattachments.js): its paths, as the feed links them
// (js/compactlinks.js), and bare names (notes.md) too. A file found stays the one it was: the agent may work in another
// folder later.

import { resolveIn, realPathsBy } from './changes.js';
import { placeOf, findsPaths } from './compactlinks.js';
import { findWebLinks } from './webaddress.js';
import { linesOf } from './util.js';

/** A file found: the path it's at. @typedef {import('./protocol.js').Host_changesResolved & { path: string }} FoundFile */
/** What a prompt was found to name, from which folders; newest: no prompt came after it yet. @typedef {{ from: string, newest: boolean, files: FoundFile[] }} Looked */
/** @typedef {import('./compactlines.js').CompactLine} CompactLine */

/** A file's name with nothing before it, after a space, a quote, a bracket or the @ an agent takes files by. */
const BARE_NAME = /(?<![\w/\\.:-])[\w-][\w.-]*\.[A-Za-z][A-Za-z0-9]{0,9}(?![\w/\\:])/g;
/** Only so many of a prompt's names are asked about: a pasted log can be full of them. */
const MOST_NAMES = 50;
/** The most prompts remembered in a chat, more than it has lines; the oldest goes. */
const MOST_KEPT = 3000;
/** @type {FoundFile[]} */
const NONE = [];

/** What each chat's prompts name, by promptId; found: how many times some were. @type {WeakMap<Tab, { prompts: Map<string, Looked>, found: number }>} */
const looked = new WeakMap();

/** @param {Tab} tab */
function knownOf(tab) {
  const known = looked.get(tab) ?? { prompts: new Map(), found: 0 };
  looked.set(tab, known);
  return known;
}

/** The bare names in a line, but for those in what's taken already. @param {string} line @param {{ start: number, end: number }[]} taken */
const namesIn = (line, taken) => [...line.matchAll(BARE_NAME)].filter(({ index, 0: name }) => !taken.some(t => index < t.end && index + name.length > t.start)).map(m => m[0]);

/** Line by line, so a pasted log's paths aren't all asked about at once. @param {ReturnType<typeof placeOf>} place @param {string} text */
async function lookIn(place, text) {
  /** @type {Set<string>} */
  const names = new Set();
  /** @type {FoundFile[]} */
  const files = [];
  for (const { line } of linesOf(text)) {
    if (!line.trim()) continue;
    const paths = await realPathsBy(t => resolveIn(place, t), line);
    const bare = namesIn(line, [...paths, ...findWebLinks(line)]).filter(name => !names.has(name)).slice(0, MOST_NAMES - names.size);
    for (const name of bare) names.add(name);
    const replies = await Promise.all([...paths.map(p => p.text), ...bare].map(t => resolveIn(place, t)));
    files.push(...replies.filter(/** @returns {reply is FoundFile} */ reply => !!reply.path && !reply.folder));
  }
  return files;
}

/** @param {Tab} tab */
const fromOf = tab => JSON.stringify(placeOf(tab));

/** Changes when a chat's prompts may name other files than before. @param {Tab} tab */
export const filesVersion = tab => `${findsPaths(tab)} ${knownOf(tab).found} ${fromOf(tab)}`;

/** The same words sent twice may name two files, and a prompt's key changes once its agent hands over. @param {CompactLine} line */
const promptId = ({ at, key, text }) => `${at ?? key}\n${text}`;

/**
 * Whether a prompt is to be looked through: at first, once more when the next one is sent (the agent may have made the
 * file by then), and, while it named nothing, from each folder the agent goes to.
 * @param {Looked | undefined} had
 * @param {string} from
 * @param {boolean} newest
 */
const isToLook = (had, from, newest) => !had || (had.from === from ? had.newest && !newest : !had.files.length);

/**
 * The files a prompt names, as far as they're known; redraw is called when more are found.
 * @param {Tab} tab
 * @param {CompactLine} line
 * @param {boolean} newest whether it's the chat's last prompt
 * @param {() => void} redraw
 */
export function promptFiles(tab, line, newest, redraw) {
  if (!findsPaths(tab)) return NONE;
  const known = knownOf(tab), from = fromOf(tab), id = promptId(line), had = known.prompts.get(id);
  if (!isToLook(had, from, newest)) return had?.files ?? NONE;
  /** @type {Looked} */
  const now = { from, newest, files: had?.files ?? NONE };
  known.prompts.delete(id);
  known.prompts.set(id, now);
  if (known.prompts.size > MOST_KEPT) known.prompts.delete(/** @type {string} */ (known.prompts.keys().next().value));
  void lookIn(placeOf(tab), line.text).then(files => {
    const more = files.filter(file => !now.files.some(({ path }) => path === file.path));
    if (!more.length || known.prompts.get(id) !== now) return;
    now.files = [...now.files, ...more];
    known.found++;
    redraw();
  });
  return now.files;
}
