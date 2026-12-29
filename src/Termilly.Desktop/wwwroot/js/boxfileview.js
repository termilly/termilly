// @ts-check
// Dropped files' names in a Chat view's prompt box, drawn as links. A text box can't hold links, so a layer over it has
// the same text, unseen, with each name marked: it takes the clicks and the right-clicks, as a link in the chat does
// (js/compactlinks.js, js/termclipboard.js). Which name is which file: js/boxfiles.js. Whoever reads the box to send its
// text asks here for it whole.

import { escapeHtml } from './ui.js';
import { BoxFiles } from './boxfiles.js';
import { fileLinkAttributes } from './chatlinktext.js';

/** @typedef {import('./boxfiles.js').BoxFile} BoxFile */
/** @typedef {{ files: BoxFiles, draw: () => void, taken: BoxFile[] }} Box taken: the files of the text taken last */

const LAYER_CLASS = 'cv-box-files';
const OPEN_TITLE = 'Click to open it';
/** @type {WeakMap<HTMLTextAreaElement, Box>} */
const boxes = new WeakMap();

/** @param {HTMLTextAreaElement} input */
function boxOf(input) {
  let box = boxes.get(input);
  if (!box) boxes.set(input, (box = { files: new BoxFiles(), draw: () => {}, taken: [] }));
  return box;
}

/** The box's text with the files' whole paths. @param {HTMLTextAreaElement} input */
export const boxText = input => boxOf(input).files.whole(input.value);

/** Empties the box as its text goes out; the text, whole. @param {HTMLTextAreaElement} input */
export function takeBoxText(input) {
  const box = boxOf(input), text = boxText(input);
  box.taken = box.files.in(input.value);
  box.files.forget();
  input.value = '';
  box.draw();
  return text;
}

/** Puts back what was taken, before anything typed meanwhile. @param {HTMLTextAreaElement} input @param {string} text */
export function putBackBoxText(input, text) {
  const box = boxOf(input);
  input.value = box.files.restored(text, box.taken, input.value);
  box.draw();
}

/**
 * Puts files in the box as their names, at the caret.
 * @param {HTMLTextAreaElement} input
 * @param {string[]} paths
 * @param {(names: string) => void} put
 */
export function putBoxFiles(input, paths, put) {
  const box = boxOf(input);
  box.files.in(input.value);
  const files = box.files.named(paths), from = input.selectionStart ?? input.value.length;
  put(files.map(f => f.name).join(' '));
  box.files.put(input.value, files, from);
  box.draw();
}

/** A dropped path is a folder, or not. @param {HTMLTextAreaElement} input @param {string} path @param {boolean} folder */
export function noteFolder(input, path, folder) {
  const box = boxOf(input);
  box.files.setFolder(path, folder);
  box.draw();
}

/**
 * The layer's text, each file's name marked.
 * @param {string} text
 * @param {import('./boxfiles.js').PlacedFile[]} files
 */
export function layerHtml(text, files) {
  let html = '', at = 0;
  for (const file of files) {
    html += escapeHtml(text.slice(at, file.start))
      + `<span class="cv-link" ${fileLinkAttributes({ text: file.path, path: file.path, folder: file.folder })} title="${escapeHtml(`${file.path}\n${OPEN_TITLE}`)}">${escapeHtml(file.name)}</span>`;
    at = file.end;
  }
  return html + escapeHtml(text.slice(at));
}

/**
 * Backspace after a name, or Delete before it, takes the whole name: it's selected, and the key then deletes it, so
 * Ctrl+Z brings it back.
 * @param {HTMLTextAreaElement} input
 * @param {KeyboardEvent} e
 */
function selectToDelete(input, e) {
  const back = e.key === 'Backspace';
  if ((!back && e.key !== 'Delete') || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || input.readOnly) return;
  const caret = input.selectionStart;
  if (caret !== input.selectionEnd) return;
  const file = boxOf(input).files.in(input.value).find(f => (back ? f.end : f.start) === caret);
  if (file) input.setSelectionRange(file.start, file.end);
}

/**
 * Draws the names over a prompt box, and keeps them on it as it's typed in, scrolled and resized.
 * @param {HTMLTextAreaElement} input
 */
export function wireBoxFiles(input) {
  const layer = input.ownerDocument.createElement('div');
  layer.className = LAYER_CLASS;
  layer.hidden = true;
  input.after(layer);
  const place = () => {
    if (layer.hidden) return; // nothing measured while there are no files
    Object.assign(layer.style, { left: `${input.offsetLeft}px`, top: `${input.offsetTop}px`, width: `${input.clientWidth}px`, height: `${input.clientHeight}px` });
    layer.scrollTop = input.scrollTop;
  };
  const box = boxOf(input);
  box.draw = () => {
    const files = box.files.in(input.value);
    if (!files.length && layer.hidden) return;
    layer.hidden = !files.length;
    layer.innerHTML = files.length ? layerHtml(input.value, files) : '';
    place();
  };
  input.addEventListener('input', box.draw);
  input.addEventListener('scroll', place);
  input.addEventListener('keydown', e => selectToDelete(input, e));
  // The box keeps the keyboard.
  layer.addEventListener('mousedown', e => e.preventDefault());
  layer.addEventListener('wheel', e => { input.scrollTop += e.deltaY; }, { passive: true });
  const watch = new ResizeObserver(place);
  watch.observe(input);
  if (input.parentElement) watch.observe(input.parentElement); // a row over the box (pictures) moves it
}
