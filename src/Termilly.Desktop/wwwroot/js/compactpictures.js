// @ts-check
// Pictures in the Chat view's prompt box (js/compact.js): each picture in the agent's input line shows small in a row
// over the box's text, with its number (one pasted in the terminal, which has no copy here, as a glyph). The pictures stay in that line, the only place that holds them,
// so the row is read off it (pictureline.js) and Full always shows the same ones. A click on one shows it whole
// (picturepreview.js); its cross, or Backspace at the start of the text, removes that picture there; Ctrl+V with a picture and no text on the clipboard, or Alt+V
// (Ctrl+V on macOS, where Option+V types a character), asks the agent for the clipboard's picture.

import { ICONS } from './ui.js';
import { showToast, TOAST } from './toasts.js';
import { platform, PLATFORM, mac } from './host.js';
import { chordOf, commandOf } from './keymap.js';
import { picturesOf, removeKeys, withoutPicture } from './pictureline.js';
import { PictureCopies } from './picturecopies.js';
import { systemClipboard } from './sysclipboard.js';
import { thumbnailOf, makeThumbnail } from './thumbnail.js';
import { previewPicture } from './picturepreview.js';

/** The row of pictures, one of them, and its parts: what shows it whole, and what removes it. */
const ROW = '.cv-pics';
const GLYPH = '.cv-pic';
const OPEN = 'button.cv-pic-open';
const REMOVE = '.cv-pic-x';
/**
 * What asks the agent for the clipboard's picture: on Windows Alt+V, the key both Claude Code and Codex take there
 * (tried: they pass over the empty paste a terminal sends for Ctrl+V with a picture, and Ctrl+V reads text); elsewhere
 * Ctrl+V itself (Claude Code on Linux passes over the empty paste and takes the key).
 */
const PICTURE_KEY = platform === PLATFORM.windows ? '\x1bv' : '\x16';
/** A clipboard item that is a picture: a file, of an image type. */
const FILE_ITEM = 'file';
const IMAGE_TYPE = 'image/';
/**
 * How long a picture asked for may take to show in the agent's line: on Windows Claude Code reads the clipboard
 * through PowerShell (4-6 s measured just to look at it, more on a busy or cold machine), then saves and shrinks the
 * picture; 8 s reported pictures that came in after all. And how long a removal may take.
 */
export const PASTE_WITHIN_MS = 30000;
export const REMOVE_WITHIN_MS = 2000;
/** The key that pastes a picture besides Ctrl+V: Alt+V, Ctrl+V on macOS. */
const PICTURE_LETTER = 'v';
/** The 8px cross on a glyph, on whole and half pixels at its size. */
const CROSS = '<svg viewBox="0 0 8 8"><path d="M1.5 1.5l5 5M6.5 1.5l-5 5"/></svg>';
const NONE_CAME = 'No picture came in. Copy one, then paste it again';
const ELSEWHERE = 'Pictures can’t be pasted to an agent on another computer';
export const NOT_REMOVED = 'The picture is still there. Open the terminal to remove it';

/**
 * @typedef {{ el: HTMLElement, input: HTMLTextAreaElement, term: () => any, line: () => string | null,
 *   row: () => string | null, lineShown: () => boolean, canSend: () => boolean, type: (data: string) => void,
 *   renumbers: () => boolean, elsewhere: () => boolean, since?: () => number }} PictureHooks
 *   el: the view; line: the agent's input line as the screen shows it; row: the same when it fits on one row, the
 *   only time its steps are known for a removal; lineShown: whether the agent shows its input line, empty or not (line
 *   is null for an empty one too); canSend: whether the agent takes keys for its
 *   line now; type: sends keys to the agent; renumbers: whether it numbers its pictures again after a removal; elsewhere: whether it runs on a paired computer;
 *   since: how new a copy must be to be of the picture with its number (ms since the epoch)
 */

/** The views a removal is under way in: one at a time. @type {WeakSet<HTMLElement>} */
const removing = new WeakSet();

/** A copy of each picture pasted here, for a prompt that goes to a new agent. @type {WeakMap<HTMLElement, PictureCopies>} */
const kept = new WeakMap();

/** The copies of the pictures pasted into a view. @param {HTMLElement} el the view */
export function pictureCopies(el) {
  const copies = kept.get(el) ?? new PictureCopies(Date.now);
  kept.set(el, copies);
  return copies;
}

/** Since when each view's copies hold, as its owner says (wirePictures). @type {WeakMap<HTMLElement, () => number>} */
const sinceIn = new WeakMap();
/** What each view's row shows. @type {WeakMap<HTMLElement, { pictures: number[], since: number }>} */
const drawn = new WeakMap();

/**
 * One picture of the row: small once its copy is, a glyph until then or without one.
 * @param {HTMLElement} el the view
 * @param {number} n its number
 * @param {number} since
 */
function pictureHtml(el, n, since) {
  const copy = pictureCopies(el).copyOf(n, since);
  const small = thumbnailOf(copy);
  if (small === undefined) void makeThumbnail(copy).then(() => showPictures(el));
  const name = `Image #${n}`;
  const shown = small ? `<button class="cv-pic-open" title="${name}"><img src="${small}" alt="${name}"></button>` : `<span class="cv-pic-open" title="${name}">${ICONS.picture}</span>`;
  return `<span class="cv-pic" data-n="${n}">${shown}<span class="cv-pic-n">${n}</span><button class="cv-pic-x" title="Remove ${name}">${CROSS}</button></span>`;
}

/**
 * Draws the pictures in the agent's line; none, and no row, without any, so the box looks as it did.
 * @param {HTMLElement} el the view
 * @param {number[]} [pictures] their numbers, in order; the ones it shows by default
 * @param {number} [since] a copy from before may be of another picture by now (ms since the epoch); as the view's owner says by default
 */
export function showPictures(el, pictures = drawn.get(el)?.pictures ?? [], since = sinceIn.get(el)?.() ?? 0) {
  const row = /** @type {HTMLElement | null} */ (el.querySelector(ROW));
  if (!row) return;
  drawn.set(el, { pictures, since });
  const html = pictures.map(n => pictureHtml(el, n, since)).join('');
  if (row.innerHTML !== html) row.innerHTML = html;
  row.hidden = !pictures.length;
  row.classList.toggle('busy', removing.has(el));
}

/**
 * The glyphs shown now, in order.
 * @param {HTMLElement} el the view
 */
export const shownPictures = el => [.../** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(GLYPH))].map(g => Number(g.dataset.n));

/**
 * Whether a picture is being removed in the view: its prompt waits, as its marks may still change.
 * @param {HTMLElement} el the view
 */
export const removingPicture = el => removing.has(el);

/**
 * Wires the box's paste and keys, and the glyphs' clicks.
 * @param {PictureHooks} h
 */
export function wirePictures(h) {
  if (h.since) sinceIn.set(h.el, h.since);
  h.input.addEventListener('paste', e => {
    const data = e.clipboardData;
    const picture = [...(data?.items ?? [])].find(item => item.kind === FILE_ITEM && item.type.startsWith(IMAGE_TYPE));
    // A copy with words too (a spreadsheet's cells) pastes its words; Alt+V takes its picture.
    if (!picture || data?.getData('text/plain').trim()) return;
    e.preventDefault();
    const copy = picture.getAsFile?.() ?? null; // gone once the paste is over
    // Asked once this paste is done with the clipboard (Windows lets one program at a time open it). A wait on top
    // only slowed it: Claude Code's PowerShell takes longer to start than the paste to end, and it was as reliable
    // without one (measured: 12 of 12, as quick as Alt+V; its odd 3-10 s reads come with Alt+V too).
    setTimeout(() => void pastePicture(h, copy));
  });
  h.input.addEventListener('keydown', e => onKey(h, e));
  // A glyph clicked leaves the keyboard in the box.
  h.el.addEventListener('mousedown', e => {
    if (/** @type {Element} */ (e.target).closest?.(GLYPH)) e.preventDefault();
  });
  h.el.addEventListener('click', e => {
    const target = /** @type {Element} */ (e.target);
    const picture = Number(/** @type {HTMLElement | null} */ (target.closest?.(GLYPH))?.dataset.n);
    if (!picture) return;
    if (target.closest(REMOVE)) void removePicture(h, picture);
    else if (target.closest(OPEN)) void previewPicture(pictureCopies(h.el).copyOf(picture, drawn.get(h.el)?.since ?? 0), `Image #${picture}`);
  });
}

/**
 * Alt+V (Ctrl+V on macOS) asks for the clipboard's picture, unless the user gave the key to something else; Backspace
 * at the start of the text removes the last picture.
 * @param {PictureHooks} h
 * @param {KeyboardEvent} e
 */
function onKey(h, e) {
  const letter = e.key.toLowerCase() === PICTURE_LETTER && !e.shiftKey && !e.metaKey;
  const pictureKey = letter && (mac ? e.ctrlKey && !e.altKey : e.altKey && !e.ctrlKey);
  if (pictureKey && !commandOf(chordOf(e))) {
    e.preventDefault();
    void pastePicture(h, clipboardPicture());
    return;
  }
  const atStart = h.input.selectionStart === 0 && h.input.selectionEnd === 0;
  const last = shownPictures(h.el).at(-1);
  if (e.key === 'Backspace' && atStart && last !== undefined && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    void removePicture(h, last);
  }
}

/**
 * The clipboard's picture, for the key that has no paste to read it from; null when it can't be read. Only on Windows:
 * WebKit asks the user first (its own Paste button).
 * @returns {Promise<Blob | null>}
 */
async function clipboardPicture() {
  if (platform !== PLATFORM.windows) return null;
  try {
    for (const item of await systemClipboard().read()) {
      const type = item.types.find(t => t.startsWith(IMAGE_TYPE));
      if (type) return await item.getType(type);
    }
  } catch (e) {
    if (!(e instanceof DOMException)) throw e;
    // Another program has it open, or the window lost the focus: the agent may still read it.
  }
  return null;
}

/**
 * Asks the agent for the clipboard's picture; says so when none shows in its line soon after.
 * @param {PictureHooks} h
 * @param {import('./picturecopies.js').Copy} copy the picture, for a new agent
 */
async function pastePicture(h, copy) {
  if (!h.canSend()) return;
  // Its agent would read that computer's clipboard, not the one the picture is on.
  if (h.elsewhere()) return note(h, ELSEWHERE);
  const before = picturesOf(h.line() ?? '');
  const copies = pictureCopies(h.el);
  const expected = copies.expect(copy, before);
  h.type(PICTURE_KEY);
  const came = await lineShows(h, () => {
    copies.settle(picturesOf(h.line() ?? ''));
    return copies.came(expected);
  }, PASTE_WITHIN_MS);
  expected.waiting = false;
  if (!came) copies.missed(expected);
  // Which picture has which number is known better now.
  showPictures(h.el, picturesOf(h.line() ?? ''));
  if (came) return;
  note(h, NONE_CAME);
}

/**
 * Removes one picture from the agent's line, and its mark from the box's text once the line shows it gone. One at a
 * time; a glyph the line no longer shows is left to the next drawing.
 * @param {PictureHooks} h
 * @param {number} picture its number
 */
async function removePicture(h, picture) {
  const line = h.row();
  if (removing.has(h.el) || !h.canSend()) return;
  const keys = line === null ? null : removeKeys(line, picture);
  if (line === null || !keys) {
    if (picturesOf(h.line() ?? '').includes(picture)) note(h, NOT_REMOVED);
    return;
  }
  removing.add(h.el);
  showPictures(h.el, picturesOf(line));
  const before = picturesOf(line).length;
  h.type(keys);
  // One fewer in a line still shown, an empty one when it was the last: a line gone for a moment, as an agent redraws
  // it, is no proof.
  const gone = await lineShows(h, () => {
    const now = h.line();
    return (now !== null || h.lineShown()) && picturesOf(now ?? '').length === before - 1;
  }, REMOVE_WITHIN_MS);
  removing.delete(h.el);
  showPictures(h.el, picturesOf(h.line() ?? ''));
  if (h.el.ownerDocument.activeElement?.closest(GLYPH) || h.el.ownerDocument.activeElement === h.el.ownerDocument.body) h.input.focus();
  if (!gone) {
    // It may still go, and the agent then numbers the others again.
    pictureCopies(h.el).doubt();
    note(h, NOT_REMOVED);
    return;
  }
  pictureCopies(h.el).removed(picture, h.renumbers());
  showPictures(h.el); // the ones left have their copies under their new numbers
  h.input.value = withoutPicture(h.input.value, picture, h.renumbers());
  h.input.dispatchEvent(new Event('input')); // the box fits its text
}

/**
 * Waits for the agent's screen to show something: true once it does, false if it hasn't in time.
 * @param {Pick<PictureHooks, 'term'>} h
 * @param {() => boolean} check
 * @param {number} within how long, in ms
 * @returns {Promise<boolean>}
 */
export function lineShows(h, check, within) {
  const term = h.term();
  if (!term) return Promise.resolve(false);
  return new Promise(resolve => {
    const end = (/** @type {boolean} */ shown) => {
      clearTimeout(timer);
      writes.dispose();
      resolve(shown);
    };
    const writes = term.onWriteParsed(() => { if (check()) end(true); });
    const timer = setTimeout(() => end(check()), within);
  });
}

/**
 * A short note, in the window the view shows in.
 * @param {PictureHooks} h
 * @param {string} text
 */
const note = (h, text) => showToast({ text, state: TOAST.failed }, h.el.ownerDocument);
