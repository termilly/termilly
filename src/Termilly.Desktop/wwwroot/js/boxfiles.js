// @ts-check
// The files dropped in a Chat view's prompt box: the box shows a file's name, and this knows which file each name is and
// where in the text it stands, so the whole path goes out with the prompt. It follows the text by comparing it with what
// it was: a name typed into is only text from then on, one cut and pasted or undone is its file again. Rules only, no
// page: js/boxfileview.js draws the names.

/**
 * A dropped file or folder: its whole path, and the name the box shows for it.
 * @typedef {{ path: string, name: string, folder?: boolean }} BoxFile
 */
/** One in the text, by character offset. @typedef {BoxFile & { start: number, end: number }} PlacedFile */

/** So many files taken out of the text are remembered, for an undo or a paste to bring back. */
const MOST_LOST = 50;
/** What touches a name and makes it part of another word or path. */
const JOINED_BEFORE = /[\p{L}\p{N}_\\/.-]$/u;
const JOINED_AFTER = /^(?:[\p{L}\p{N}_\\/-]|\.[\p{L}\p{N}_])/u;
const SEPARATORS = /[\\/]+/;
const NEEDS_QUOTES = /\s/;

/** A path with spaces is quoted, so it reads as one. @param {string} path */
export const writtenPath = path => (NEEDS_QUOTES.test(path) ? `"${path}"` : path);

/** The last count parts of a path. @param {string} path @param {number} count */
function tailOf(path, count) {
  const separator = path.includes('\\') ? '\\' : '/';
  return path.split(SEPARATORS).filter(Boolean).slice(-count).join(separator) || path;
}

/**
 * The shortest name for a path that no other file here has: app.js, then src\app.js, then more of it.
 * @param {string} path
 * @param {BoxFile[]} others
 */
function nameFor(path, others) {
  const taken = new Set(others.filter(f => f.path !== path).map(f => f.name));
  const parts = path.split(SEPARATORS).filter(Boolean).length;
  for (let count = 1; count < parts; count++) {
    const name = tailOf(path, count);
    if (!taken.has(name)) return name;
  }
  return path;
}

/** @param {string} text @param {number} start @param {number} end */
const standsAlone = (text, start, end) => !JOINED_BEFORE.test(text.slice(0, start)) && !JOINED_AFTER.test(text.slice(end));

/**
 * What changed from one text to another: [from, to) of the new one, and how much longer it is.
 * @param {string} before
 * @param {string} after
 */
function changeOf(before, after) {
  const shorter = Math.min(before.length, after.length);
  let from = 0;
  while (from < shorter && before[from] === after[from]) from++;
  let same = 0;
  while (same < shorter - from && before.at(-1 - same) === after.at(-1 - same)) same++;
  return { from, oldTo: before.length - same, to: after.length - same, longer: after.length - before.length };
}

/** The files in one prompt box. */
export class BoxFiles {
  #text = '';
  /** @type {PlacedFile[]} */
  #placed = [];
  /** Taken out of the text. @type {BoxFile[]} */
  #lost = [];

  /** The files in the text, in its order. @param {string} text the box's, as it is now */
  in(text) {
    this.#follow(text);
    return this.#placed;
  }

  /**
   * Files about to go in the text, each with the name to put there.
   * @param {string[]} paths
   */
  named(paths) {
    /** @type {BoxFile[]} */
    const files = [];
    for (const path of paths) files.push({ path, name: nameFor(path, [...this.#placed, ...this.#lost, ...files]) });
    return files;
  }

  /**
   * Files whose names were just put in the text, one after another.
   * @param {string} text
   * @param {BoxFile[]} files
   * @param {number} from where they were put
   */
  put(text, files, from) {
    this.#follow(text);
    let at = from;
    for (const file of files) {
      const start = text.indexOf(file.name, at), end = start + file.name.length;
      if (start < 0) return;
      this.#placed = this.#placed.filter(f => f.end <= start || f.start >= end);
      this.#placed.push({ ...file, start, end });
      at = end;
    }
    this.#placed.sort((a, b) => a.start - b.start);
  }

  /** What a path turned out to be. @param {string} path @param {boolean} folder */
  setFolder(path, folder) {
    for (const file of [...this.#placed, ...this.#lost]) if (file.path === path) file.folder = folder;
  }

  /** The text with each file's whole path in place of its name. @param {string} text */
  whole(text) {
    let out = '', at = 0;
    for (const file of this.in(text)) {
      out += text.slice(at, file.start) + writtenPath(file.path);
      at = file.end;
    }
    return out + text.slice(at);
  }

  /**
   * Text that went out whole and comes back before what the box has now: with its files' names again.
   * @param {string} whole
   * @param {BoxFile[]} files the ones it had, in its order
   * @param {string} now the box's text
   */
  restored(whole, files, now) {
    let out = '', at = 0;
    /** @type {PlacedFile[]} */
    const back = [];
    for (const { path, name, folder } of files) {
      const written = writtenPath(path), start = whole.indexOf(written, at);
      if (start < 0) continue;
      out += whole.slice(at, start);
      back.push({ path, name, folder, start: out.length, end: out.length + name.length });
      out += name;
      at = start + written.length;
    }
    out += whole.slice(at);
    const here = this.in(now), text = [out, now].filter(Boolean).join('\n'), moved = text.length - now.length;
    this.#placed = [...back, ...here.map(f => ({ ...f, start: f.start + moved, end: f.end + moved }))];
    this.#text = text;
    return text;
  }

  /** The prompt went: its files are no longer looked for in what's typed next. */
  forget() {
    this.#text = '';
    this.#placed = [];
    this.#lost = [];
  }

  /** @param {string} text */
  #follow(text) {
    if (text === this.#text) return;
    const { from, oldTo, to, longer } = changeOf(this.#text, text);
    this.#text = text;
    /** @type {PlacedFile[]} */
    const kept = [];
    for (const file of this.#placed) {
      const moved = file.start >= oldTo ? { ...file, start: file.start + longer, end: file.end + longer } : file;
      const untouched = file.end <= from || file.start >= oldTo;
      if (untouched && standsAlone(text, moved.start, moved.end)) kept.push(moved);
      else this.#lost.push({ path: file.path, name: file.name, folder: file.folder });
    }
    this.#placed = kept;
    // The longest name first: "notes.md" is in "My notes.md" too.
    this.#lost.sort((a, b) => b.name.length - a.name.length);
    this.#lost = this.#lost.filter(file => !this.#findAgain(file, from, to)).slice(-MOST_LOST);
    this.#placed.sort((a, b) => a.start - b.start);
  }

  /**
   * A file whose name came in whole with the last change (a paste, an undo; not typed letter by letter), or stands alone again after it.
   * @param {BoxFile} file
   * @param {number} from
   * @param {number} to
   */
  #findAgain(file, from, to) {
    const { name } = file;
    if (from !== to && to - from < name.length) return false;
    // It may begin before the change: letters that were there already count as unchanged.
    const first = Math.max(0, from - name.length), last = to;
    for (let start = this.#text.indexOf(name, first); start >= 0 && start <= last; start = this.#text.indexOf(name, start + 1)) {
      const end = start + name.length;
      if (!standsAlone(this.#text, start, end) || this.#placed.some(f => start < f.end && end > f.start)) continue;
      this.#placed.push({ ...file, start, end });
      return true;
    }
    return false;
  }
}
