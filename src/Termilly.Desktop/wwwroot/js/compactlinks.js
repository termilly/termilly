// @ts-check
// Links in the compact view (js/compact.js), as in the terminal: web addresses open in the browser (Ctrl+click, or a
// plain click as Settings › Terminal says). A text file opens in Notepad, on a page of the chat's workspace; other paths
// open with Ctrl+click as one printed in the terminal does (the change preview, the file manager). Which paths are real is the host's to say, so a
// line's paths are asked for once, and the view draws again when they're known.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, wsById, isRemote, emit, EVENTS } from './store.js';
import { findTask } from './todo.js';
import { COMPACT_KIND } from './constants.js';
import { resolveIn, realPathsBy, openResolved } from './changes.js';
import { plainClick } from './weblinks.js';
import { COPY_HINT } from './termlinks.js';
import { linesOf } from './util.js';
import { LINK_CLASS, WEB_ATTR, TASK_ATTR, PLAIN_ATTR } from './compactlines.js';
import { opensInNotepad } from './fileicons.js';

/** @typedef {import('./compactlines.js').CompactLine} CompactLine */
/** @typedef {import('./compactlines.js').TextLink} TextLink */
/** @typedef {import('./compactlines.js').LineLinks} LineLinks */

/** Only the newest lines are looked through for paths: each candidate is a question to the host. */
const MAX_LINKED = 400;
/** More texts remembered than this, and they're asked again. */
const MAX_KNOWN = 3000;
/** No paths: the same list each time, so a line without any reads as unchanged (js/linecache.js). @type {TextLink[]} */
const NO_PATHS = [];
/** The lines that may hold paths. */
const LINKED_KINDS = new Set(/** @type {string[]} */ ([COMPACT_KIND.prompt, COMPACT_KIND.reply, COMPACT_KIND.tool]));
const NOTEPAD_TITLE = 'Click to open it in Notepad';
/** The view's class while Ctrl is held: a link under the mouse shows it opens. */
export const CTRL_CLASS = 'cv-ctrl';

/**
 * The paths found in each text, per terminal; null while they're asked for.
 * @type {WeakMap<Tab, Map<string, TextLink[] | null>>}
 */
const found = new WeakMap();

/**
 * Where the agent's paths are found from: the folder it works in, then the terminal's.
 * @param {Tab} tab
 */
export const placeOf = tab => ({ id: tab.id, cwd: tab.agent?.folder ?? tab.cwd ?? null, wsCwd: wsById(tab.wsId)?.cwd ?? null, remote: isRemote(tab) || !!tab.virtual });

/**
 * Whether a chat's file opens in Notepad: a text file on this computer.
 * @param {Tab} tab
 * @param {{ path?: string | null, folder?: boolean }} file
 */
const forNotepad = (tab, { path, folder }) => !!path && !folder && !isRemote(tab) && opensInNotepad(path.split(/[\\/]/).at(-1) ?? '');

/** Path links are on as in the terminal (Settings › Change preview). */
const pathsOn = () => state.settings.changes.enabled && state.settings.changes.links;

/**
 * The paths in a text that lead somewhere, line by line, with their tooltips (no Ctrl+C here).
 * @param {Tab} tab
 * @param {string} text
 * @returns {Promise<TextLink[]>}
 */
async function findPaths(tab, text) {
  const place = placeOf(tab);
  const lines = linesOf(text).filter(l => l.line.trim());
  const each = await Promise.all(lines.map(async ({ line, from }) =>
    (await realPathsBy(t => resolveIn(place, t), line)).map(p => ({
      start: from + p.start, end: from + p.end, text: p.text, folder: p.folder,
      ...(forNotepad(tab, p) ? { plain: true, title: `${p.text}\n${NOTEPAD_TITLE}` } : { title: `${p.text}\n${(p.title ?? '').replace(`\n${COPY_HINT}`, '')}` }),
    }))));
  return each.flat();
}

/**
 * The lines' links for drawing them: the paths known so far (the rest are asked for, and redraw is called once some
 * are found), and how web addresses open.
 * @param {Tab} tab
 * @param {CompactLine[]} lines
 * @param {() => void} redraw
 * @returns {LineLinks}
 */
export function lineLinks(tab, lines, redraw) {
  let known = found.get(tab);
  if (!known || known.size > MAX_KNOWN) found.set(tab, (known = new Map()));
  const map = known;
  const on = findsPaths(tab);
  const newest = new Set(lines.slice(-MAX_LINKED).filter(l => LINKED_KINDS.has(l.kind)).map(l => l.text));
  return {
    plainClick: plainClick(),
    paths: line => {
      if (!on || !newest.has(line.text)) return NO_PATHS;
      const have = map.get(line.text);
      if (have !== undefined) return have ?? NO_PATHS;
      map.set(line.text, null);
      findPaths(tab, line.text).then(paths => {
        map.set(line.text, paths);
        if (paths.length) redraw();
      }, () => map.set(line.text, NO_PATHS));
      return NO_PATHS;
    },
  };
}

/** Whether a chat's paths are looked for: a paired computer's files aren't here, a path of its could name another file on this one. @param {Tab} tab */
export const findsPaths = tab => pathsOn() && !tab.virtual;

/**
 * Opens a link clicked in the view, as the terminal would: a web address in the browser, a path's file in the change
 * preview, a folder in the file manager, a web page in the browser; with a plain click too, a To do task in To do and a
 * text file in Notepad. A click that ended a selection opens nothing.
 * @param {Tab} tab
 * @param {MouseEvent} e
 * @returns {boolean} whether the click was on a link
 */
export function clickLink(tab, e) {
  const link = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest?.(`.${LINK_CLASS}`));
  if (!link) return false;
  const selection = link.ownerDocument.getSelection();
  if (selection && !selection.isCollapsed) return true;
  const text = link.dataset.link ?? '';
  const task = link.getAttribute(TASK_ATTR);
  if (task) {
    const found = findTask(task);
    if (found) emit(EVENTS.openTodo, { ref: found.ref, taskId: task });
    return true;
  }
  if (link.hasAttribute(WEB_ATTR)) {
    if (e.ctrlKey || plainClick()) send(PAGE.openUrl, { url: text });
    return true;
  }
  if (e.ctrlKey || link.hasAttribute(PLAIN_ATTR)) void openPath(tab, text);
  return true;
}

/**
 * Opens what a path in a chat leads to.
 * @param {Tab} tab
 * @param {string} text
 */
async function openPath(tab, text) {
  const reply = await resolveIn(placeOf(tab), text), ws = wsById(tab.wsId);
  const instead = () => openResolved(tab, reply);
  if (ws && forNotepad(tab, reply)) emit(EVENTS.openFilePage, { path: reply.path, ws, line: reply.line ?? null, instead });
  else instead();
}

/**
 * Shows, while Ctrl is held over the view, that its links open.
 * @param {HTMLElement} el the view
 */
export function wireCtrl(el) {
  /** @param {KeyboardEvent | MouseEvent} e */
  const set = e => el.classList.toggle(CTRL_CLASS, e.ctrlKey);
  el.addEventListener('mousemove', set);
  el.addEventListener('keydown', set);
  el.addEventListener('keyup', set);
  el.addEventListener('mouseleave', () => el.classList.remove(CTRL_CLASS));
}
