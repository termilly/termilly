// @ts-check
// Pictures that go along with a prompt to a new agent (js/nextprompt.js, js/worksin.js). They are in the input line of
// the agent here, where no other agent can read them, so their copies (js/picturecopies.js) are saved as files, and each
// file's path is pasted into the new agent, which turns it into a picture (tried: Claude Code and Codex, on Windows too).
// Its number may be another one there: the prompt's marks follow.

import { request, mac } from './host.js';
import { PAGE } from './protocol.js';
import { PASTE_START, PASTE_END } from './agentbox.js';
import { base64Of } from './filebase64.js';
import { lineShows, PASTE_WITHIN_MS, REMOVE_WITHIN_MS, NOT_REMOVED } from './compactpictures.js';
import { picturesOf, removeAllKeys, renumbered, markOf } from './pictureline.js';

/** The keys that paste a picture so that a copy of it is kept (compactpictures.js). */
const PASTE_KEYS = mac ? 'Cmd+V' : 'Ctrl+V';

const ARRIVING = 'A picture is still coming in. Send again once it shows.';
const LEFT_LATE = 'The pictures didn’t leave the agent’s line in time. Your prompt names their files instead.';

/** An agent's input line. @typedef {Pick<import('./compactpictures.js').PictureHooks, 'term' | 'line' | 'row' | 'lineShown' | 'canSend' | 'type'>} AgentLine */
/** A picture on its way: its number here, its bytes, and its file. @typedef {{ number: number, copy: Blob, path: string }} CarriedFile */
/**
 * What goes along, or why it can't. withPaths: a text for the user to paste, with the files' paths for its pictures;
 * putBack: the text again, for the prompt box, with the pictures back in the agent's line.
 * @typedef {{ files: CarriedFile[], problem: string | null, withPaths: (text: string) => string, putBack: (text: string) => Promise<string> }} Taken
 */

/** @param {CarriedFile[]} files @param {string} text */
function withPaths(files, text) {
  const apart = files.filter(f => !text.includes(markOf(f.number)));
  const named = files.reduce((t, f) => t.replaceAll(markOf(f.number), () => `"${f.path}"`), text);
  return [named, ...apart.map(f => `"${f.path}"`)].filter(Boolean).join('\n');
}

/** @param {string} problem @returns {Taken} */
const cant = problem => ({ files: [], problem, withPaths: text => text, putBack: async text => text });

/** No pictures: the prompt is only its words. @returns {Taken} */
export const nothingTaken = () => ({ files: [], problem: null, withPaths: text => text, putBack: async text => text });

/**
 * Takes the pictures out of an agent's line, for a new agent. None is touched unless all can go.
 * @param {AgentLine} here
 * @param {import('./picturecopies.js').PictureCopies} copies
 * @param {{ numbers: number[], since: number, remove: boolean }} how since: no copy made before is trusted (ms since the
 *   epoch); remove: whether they leave the line here, which goes on being used
 * @returns {Promise<Taken>}
 */
export async function takePictures(here, copies, { numbers, since, remove }) {
  if (copies.arriving) return cant(ARRIVING);
  const { pictures, missing } = await copies.of(numbers, since);
  if (missing.length) {
    const [them, are] = missing.length === 1 ? ['it', `Image #${missing[0]}`] : ['them', `Images ${missing.map(n => `#${n}`).join(', ')}`];
    return cant(`${are} can’t go to a new agent. Remove ${them}, then paste ${them} again with ${PASTE_KEYS}.`);
  }
  const saved = await Promise.all([...pictures].map(async ([number, copy]) => ({ number, copy, ...await save(copy) })));
  const failed = saved.find(f => !f.path);
  if (failed) return cant(`The pictures couldn’t be saved for the new agent. ${failed.error ?? ''}`.trim());
  const files = saved.map(({ number, copy, path }) => ({ number, copy, path: path ?? '' }));
  const keys = remove ? removalKeys(here, numbers) : '';
  if (keys === null) return cant(NOT_REMOVED);
  // They may still go after that: the text names their files, so none is lost.
  if (keys && !await removeFrom(here, keys, numbers.length)) return { ...cant(LEFT_LATE), putBack: async text => withPaths(files, text) };
  return {
    files, problem: null,
    withPaths: text => withPaths(files, text),
    putBack: text => (remove ? backInto(here, copies, files, text) : Promise.resolve(text)),
  };
}

/** @param {Blob} copy @returns {Promise<{ path: string | null, error?: string | null }>} */
async function save(copy) {
  try {
    return await request(PAGE.clipSavePicture, { data: await base64Of(copy), mediaType: copy.type });
  } catch (e) {
    // A copied file's picture, and the file went meanwhile.
    if (!(e instanceof DOMException)) throw e;
    return { path: null, error: e.message };
  }
}

/** The keys that remove the pictures, null when they can't be now. @param {AgentLine} here @param {number[]} numbers */
function removalKeys(here, numbers) {
  const line = here.row();
  return line !== null && here.canSend() ? removeAllKeys(line, numbers) : null;
}

/** @param {AgentLine} here @param {string} keys @param {number} count @returns {Promise<boolean>} whether they are gone */
async function removeFrom(here, keys, count) {
  const left = picturesOf(here.line() ?? '').length - count;
  here.type(keys);
  return lineShows(here, () => {
    const now = here.line();
    return (now !== null || here.lineShown()) && picturesOf(now ?? '').length === left;
  }, REMOVE_WITHIN_MS);
}

/**
 * Pastes the files into an agent's line, each once the one before shows.
 * @param {AgentLine} there
 * @param {CarriedFile[]} files
 * @returns {Promise<Map<number, number> | null>} their numbers there, by those they had; null when one didn't come
 */
async function pasteInto(there, files) {
  /** @type {Map<number, number>} */
  const numbers = new Map();
  for (const { number, path } of files) {
    if (!there.canSend()) return null;
    const before = picturesOf(there.line() ?? '');
    const added = () => picturesOf(there.line() ?? '').find(n => !before.includes(n));
    there.type(PASTE_START + path + PASTE_END);
    await lineShows(there, () => added() !== undefined, PASTE_WITHIN_MS);
    const now = added();
    if (now === undefined) return null;
    numbers.set(number, now);
  }
  return numbers;
}

/**
 * The prompt couldn't go: its pictures are pasted into the line they came from. Where that fails too, the text names
 * their files, which the agent can read.
 * @param {AgentLine} here
 * @param {import('./picturecopies.js').PictureCopies} copies
 * @param {CarriedFile[]} files
 * @param {string} text
 */
async function backInto(here, copies, files, text) {
  const numbers = await pasteInto(here, files);
  if (!numbers) return withPaths(files, text);
  for (const f of files) copies.keep(/** @type {number} */ (numbers.get(f.number)), f.copy);
  return renumbered(text, numbers);
}

/**
 * Sends a prompt to a new agent: its pictures first, then the words, by the pictures' numbers there.
 * @param {AgentLine} there
 * @param {Taken} taken
 * @param {string} prompt
 * @param {(prompt: string) => Promise<boolean>} type types the words and presses Enter; whether it went
 * @returns {Promise<boolean>} whether it went, with every picture
 */
export async function typeCarried(there, taken, prompt, type) {
  const numbers = await pasteInto(there, taken.files);
  return !!numbers && type(renumbered(prompt, numbers));
}
