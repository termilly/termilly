// @ts-check
// Attachments beside a chat in Focus (js/focussideitems.js): the images sent with the user's prompts and the files their
// words name, in groups, each there only with something in it. A row opens what it names, its time goes to its prompt.

import { escapeHtml, ICONS } from './ui.js';
import { clockOf, pictureNames } from './compactlines.js';
import { promptFiles, filesVersion } from './promptfiles.js';
import { fileKind, FILE_KIND } from './fileicons.js';
import { PROMPT } from './focussides.js';
import { SIDE_ITEM } from './focussiderules.js';
import { nameHtml, limitedHtml } from './focussiderows.js';

/** @typedef {import('./chatprompts.js').OwnPrompt} OwnPrompt */
/** opens: what a click on its row opens, as attributes. @typedef {{ name: string, title: string, opens: string } & OwnPrompt} Attachment */
/** @typedef {{ images: Attachment[], files: Attachment[] }} Attachments */

/** A row that opens a picture of a prompt (js/chatpictures.js), and one that opens a file, by where it is. */
export const PICTURE = 'data-beside-picture';
export const FILE = 'data-beside-file';
/** The groups, by what opens their long list. */
const IMAGES = `${SIDE_ITEM.sent}-images`;
const FILES = `${SIDE_ITEM.sent}-files`;
const NAME = Object.freeze({ [IMAGES]: 'Images', [FILES]: 'Files' });

/** Those of a chat's prompts, and the files' version they were gathered at: a working agent's chat is drawn many times a second. @type {WeakMap<OwnPrompt[], { version: string } & Attachments>} */
const gathered = new WeakMap();

/** @param {OwnPrompt} prompt @returns {Attachment[]} */
const picturesWith = ({ line, at }) => pictureNames(line).map((name, i) => ({ name, title: name, opens: `${PICTURE} data-line="${escapeHtml(line.key)}" data-shot="${i}"`, line, at }));

/**
 * What the prompts came with, oldest first; a file named in several is there once, where it was named last.
 * @param {OwnPrompt[]} prompts
 * @param {(line: OwnPrompt['line']) => { path: string }[]} filesOf
 * @returns {Attachments}
 */
export function attachmentsIn(prompts, filesOf) {
  /** @type {Map<string, Attachment>} */
  const found = new Map();
  for (const { line, at } of prompts) {
    for (const { path } of filesOf(line)) {
      found.delete(path);
      found.set(path, { name: path.split(/[\\/]/).at(-1) ?? path, title: path, opens: `${FILE}="${escapeHtml(path)}"`, line, at });
    }
  }
  const named = [...found.values()], isImage = (/** @type {Attachment} */ { name }) => fileKind(name) === FILE_KIND.picture;
  return { images: [...prompts.flatMap(picturesWith), ...named.filter(isImage)].sort((a, b) => a.at - b.at), files: named.filter(one => !isImage(one)) };
}

/** @param {import('./focussiderows.js').SideContext} c @returns {Attachments} */
function attachmentsOf({ tab, prompts, redraw }) {
  const version = filesVersion(tab), had = gathered.get(prompts);
  if (had?.version === version) return had;
  const now = { version, ...attachmentsIn(prompts, line => promptFiles(tab, line, line === prompts.at(-1)?.line, redraw)) };
  gathered.set(prompts, now);
  return now;
}

/** @param {string} icon @returns {(one: Attachment) => string} */
const rowHtml = icon => ({ name, title, opens, line, at }) =>
  `<div class="beside-attachment"><button class="beside-row" ${opens} title="${escapeHtml(title)}">${icon}${nameHtml(name)}</button>`
  + `<button class="beside-when" ${PROMPT}="${at}" title="Go to the prompt">${line.at == null ? 'Prompt' : escapeHtml(clockOf(line.at))}</button></div>`;

/** @param {import('./focussiderows.js').SideContext} c */
export function attachmentsHtml(c) {
  const { images, files } = attachmentsOf(c);
  const group = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {Attachment[]} */ all) => all.length
    && `<p class="beside-sub">${NAME[id]}</p>${limitedHtml(id, all, rowHtml(icon), { all: !!c.open?.has(id), last: true })}`;
  return [group(IMAGES, ICONS.picture, images), group(FILES, ICONS.file, files)].filter(Boolean).join('');
}
