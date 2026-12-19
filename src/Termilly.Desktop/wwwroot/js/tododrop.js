// @ts-check
// Files, links and text dragged into To do: on a task (its row or its page) they join it, anywhere else in the list they
// make a new one. They come from the file manager, a browser, the Files panel (PATH_DRAG) and Clipboard (CLIP_DRAG).
// A task's own row dragged to another place is js/todopanel.js's.

import { droppedPaths } from './host.js';
import { targetOf, find, PATH_DRAG, SERVER_PATHS, CLIP_DRAG } from './dom.js';
import { takeClip } from './clipboard.js';
import { toastHere, TOAST } from './toasts.js';

/** @typedef {import('./todofiles.js').Attachment} Attachment */
/** @typedef {import('./todo.js').ListRef} ListRef */
/** What was dropped: files, or a link or text. @typedef {{ files: Attachment, name: string, text?: undefined } | { text: string, files?: undefined }} Dropped */

/** What a drag carries (DataTransfer.types). */
const CARRIES = Object.freeze({ files: 'Files', link: 'text/uri-list', text: 'text/plain' });
const FILE_KINDS = [CARRIES.files, PATH_DRAG, CLIP_DRAG];
const TEXT_KINDS = [CARRIES.link, CARRIES.text];
const COPY_EFFECT = 'copy';
/** A box text is dropped into by itself. */
const TEXT_BOX = 'input, textarea';
const OVER = 'td-over';
const WEB_ADDRESS = /^https?:/i;
const PATH_END = /[\\/]+$/;

/** A path's last part. @param {string} path */
const nameOf = path => path.replace(PATH_END, '').split(/[\\/]/).pop() ?? path;

/**
 * Files at paths, or null for none.
 * @param {string[]} paths
 * @returns {Dropped | null}
 */
const atPaths = paths => (paths.length ? { files: { paths }, name: nameOf(paths[0]) } : null);

/** The address a drag carries; '' when it's none. @param {DataTransfer} data */
const linkOf = data => data.getData(CARRIES.link).split(/\r?\n/).find(line => line && !line.startsWith('#')) ?? '';

/**
 * What a drop carries. Its data can be read only while the drop is handled, so all of it is taken at once; only a clip is
 * asked for after.
 * @param {DataTransfer} data
 * @returns {Dropped | null | Promise<Dropped | null>}
 */
export function readDrop(data) {
  const clip = data.getData(CLIP_DRAG);
  if (clip) return takeClip(clip).then(taken => (taken?.path ? atPaths([taken.path]) : taken?.text ? { text: taken.text } : null));
  const panelPaths = data.getData(PATH_DRAG);
  if (panelPaths) {
    if (!data.types.includes(SERVER_PATHS)) return atPaths(panelPaths.split('\n').filter(Boolean));
    toastHere({ text: 'These files are on another computer. Download them first', state: TOAST.failed });
    return null;
  }
  const files = [...data.files];
  const link = linkOf(data);
  if (files.length) {
    // A picture dragged out of a web page is no file here yet: only its content comes.
    if (WEB_ADDRESS.test(link)) return { files: { content: files }, name: files[0].name };
    if (window.chrome?.webview) return { files: { dropped: files }, name: files[0].name };
    return atPaths(droppedPaths(data)) ?? { files: { content: files }, name: files[0].name };
  }
  const text = (WEB_ADDRESS.test(link) ? link : data.getData(CARRIES.text)).trim();
  return atPaths(droppedPaths(data)) ?? (text ? { text } : null);
}

/**
 * @typedef {object} DropOptions
 * @property {HTMLElement} panel
 * @property {HTMLElement} list
 * @property {HTMLElement} page
 * @property {() => boolean} moving whether a task's own row is dragged
 * @property {(el: HTMLElement) => { id: string, el: HTMLElement } | null} taskAt the task something is on; null for one that can't be changed
 * @property {(id: string, what: Dropped) => void} onTask
 * @property {() => ListRef | null} listNow the list shown
 * @property {(ref: ListRef, what: Dropped) => void} onList
 */

/**
 * Where a drag would go: a task, the list for a new one (no task), or nowhere here.
 * @param {DragEvent} e
 * @param {DropOptions} options
 */
function placeOf(e, { list, moving, taskAt }) {
  const types = e.dataTransfer?.types ?? [];
  const hasFiles = FILE_KINDS.some(kind => types.includes(kind));
  const target = targetOf(e);
  if (moving() || (!hasFiles && !TEXT_KINDS.some(kind => types.includes(kind)))) return null;
  // Text goes into a box where it's let go, as anywhere.
  if (!hasFiles && target.closest(TEXT_BOX)) return null;
  const task = taskAt(target);
  if (task) return { task, says: hasFiles ? 'Attach to this task' : 'Add to this task' };
  return list.contains(target) && !target.closest('.td-task') ? { task: null, says: '' } : null;
}

/** Takes what's dragged into To do. @param {DropOptions} options */
export function wireDrops(options) {
  const { panel, page, listNow, onTask, onList } = options;
  const newRow = find(panel, '.td-new-row');
  /** @type {HTMLElement | null} */
  let lit = null;
  /** @param {HTMLElement | null} el @param {string} [says] */
  const light = (el, says = '') => {
    if (lit !== el) lit?.classList.remove(OVER);
    lit = el;
    newRow.hidden = el !== newRow;
    if (!el || el === newRow) return;
    el.classList.add(OVER);
    el.dataset.over = says;
  };

  panel.addEventListener('dragover', e => {
    const place = placeOf(e, options);
    light(place ? place.task?.el ?? newRow : null, place?.says);
    if (!place || !e.dataTransfer) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = COPY_EFFECT;
  });
  panel.addEventListener('dragleave', e => {
    if (!panel.contains(/** @type {Node | null} */ (e.relatedTarget))) light(null);
  });
  panel.addEventListener('drop', async e => {
    const place = placeOf(e, options);
    light(null);
    if (!place || !e.dataTransfer) return;
    e.preventDefault();
    e.stopPropagation();
    // As it is now: another list can be shown once a clip has come.
    const ref = listNow();
    const what = await readDrop(e.dataTransfer);
    if (!what) return;
    if (place.task) onTask(place.task.id, what);
    else if (ref) onList(ref, what);
  });
  // Files let go beside a task that can't take them mustn't open in place of the app.
  for (const kind of /** @type {const} */ (['dragover', 'drop'])) page.addEventListener(kind, e => { if (e.dataTransfer?.types.includes(CARRIES.files)) e.preventDefault(); });
}
