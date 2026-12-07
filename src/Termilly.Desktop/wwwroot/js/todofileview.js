// @ts-check
// How a To do task's files look: a card for each on its page (a picture shows itself), a picture opened large over the
// window, and the paperclip with their count in the list. js/todofiles.js keeps them.

import { escapeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { sizeText } from './filepaths.js';
import { filesWord, isPicture } from './todofilenames.js';
import { openFile, pictureOf } from './todofiles.js';

/** What a click on a file's card does (data-td, js/todopanel.js). */
export const FILE_ACTION = Object.freeze({ open: 'openFile', remove: 'removeFile' });
const PICTURE_SLOT = 'img[data-picture]';
const OPEN_BUTTON = '[data-open]';

/** What a card says after the file's name: how many lines text has, or its size. @param {TaskFile} file */
const aboutFile = file => (file.lines ? `${file.lines} line${file.lines === 1 ? '' : 's'}` : sizeText(file.size));

/**
 * @param {string} task
 * @param {TaskFile} file
 * @param {boolean} removable
 */
function cardHtml(task, file, removable) {
  const name = escapeHtml(file.name);
  const about = escapeHtml(aboutFile(file));
  const inside = isPicture(file.name)
    ? `${ICONS.picture}<img data-of="${escapeHtml(task)}" data-picture="${name}" alt="" hidden><span class="td-file-name">${name}</span>`
    : `${ICONS.file}<span class="td-file-name">${name}</span><small>${about}</small>`;
  const drop = removable ? `<button type="button" class="td-file-drop" data-td="${FILE_ACTION.remove}" data-name="${name}" title="Remove" aria-label="Remove ${name}">${ICONS.close}</button>` : '';
  return `<span class="td-file${isPicture(file.name) ? ' picture' : ''}"><button type="button" class="td-file-open" data-td="${FILE_ACTION.open}" data-name="${name}" title="${name}, ${about}">${inside}</button>${drop}</span>`;
}

/**
 * A card for each file. Their pictures are put in by showPictures, not here: each is the whole picture, and this is drawn
 * again and again as the task is typed in.
 * @param {string} task
 * @param {readonly TaskFile[]} files
 * @param {boolean} removable
 */
export const cardsHtml = (task, files, removable) => (files.length ? `<div class="td-files">${files.map(file => cardHtml(task, file, removable)).join('')}</div>` : '');

/**
 * Puts the pictures in the cards drawn in `el`, as they come. Each card says whose it is: another task can be shown by then.
 * @param {HTMLElement} el
 */
export function showPictures(el) {
  for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (el.querySelectorAll(PICTURE_SLOT))) {
    if (!img.hidden) continue;
    const picture = pictureOf(img.dataset.of ?? '', img.dataset.picture ?? '', () => showPictures(el));
    if (!picture) continue;
    img.src = picture;
    img.hidden = false;
  }
}

/** The paperclip in a task's row, with how many files it has. @param {TodoTask} task */
export const clipHtml = task => (task.files?.length ? `<span class="td-clip" title="${filesWord(task.files.length)}">${ICONS.clip}${task.files.length}</span>` : '');

/**
 * Opens a task's file: a picture large over the window, anything else in its own app.
 * @param {string} task
 * @param {string} name
 * @param {Document} doc the window it's asked in
 */
export function openAttached(task, name, doc) {
  const picture = pictureOf(task, name, () => openAttached(task, name, doc));
  if (picture) showLarge(picture, { task, name }, doc);
  else if (picture === '') openFile(task, name);
}

/**
 * A picture over the window: a click or Escape closes it, and Open shows it in its own app.
 * @param {string} picture
 * @param {{ task: string, name: string }} file
 * @param {Document} doc
 */
function showLarge(picture, { task, name }, doc) {
  const had = /** @type {HTMLElement | null} */ (doc.activeElement);
  const holder = doc.createElement('div');
  holder.innerHTML = `<div class="td-viewer" role="dialog" tabindex="-1" aria-label="${escapeHtml(name)}"><img alt="${escapeHtml(name)}"><div class="td-viewer-bar"><span>${escapeHtml(name)}</span><button type="button" class="btn small" data-open>Open</button></div></div>`;
  const over = /** @type {HTMLElement} */ (holder.firstElementChild);
  /** @type {HTMLImageElement} */ (over.querySelector('img')).src = picture;
  const close = () => {
    over.remove();
    if (had?.isConnected) had.focus();
  };
  over.addEventListener('click', e => {
    if (targetOf(e).closest(OPEN_BUTTON)) openFile(task, name);
    close();
  });
  over.addEventListener('keydown', e => {
    // Nothing under it hears the keys while it's up; Tab stays on its one button.
    e.stopPropagation();
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      e.preventDefault();
      /** @type {HTMLElement} */ (over.querySelector(OPEN_BUTTON)).focus();
    }
  });
  doc.body.append(over);
  over.focus();
}
