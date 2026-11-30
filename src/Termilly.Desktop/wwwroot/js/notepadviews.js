// @ts-check
// A Notepad page's view switches (its toolbar, js/notepad.js): what each is while the page has never set it, and the
// Markdown switch a page gets from the file it's opened from or saved to.

/** @typedef {import('./store.js').NotepadPage} NotepadPage */
/** @typedef {import('./store.js').NotepadState} NotepadState */

/** A page's view switches, and what each is while the page has never set it. */
export const VIEW_DEFAULTS = Object.freeze({ links: true, wrap: true, numbers: false, highlight: false, markdown: false });
/** @typedef {keyof typeof VIEW_DEFAULTS} ViewSwitch */

/**
 * The switch that's the page's own: what the page is, never taken from the Notepad, so a new page is plain text unless
 * its file is Markdown.
 */
const MARKDOWN = 'markdown';
/**
 * The switches the Notepad keeps when its last page closes, for the next new page: all but Markdown.
 * @type {readonly Exclude<ViewSwitch, typeof MARKDOWN>[]}
 */
export const CARRIED_VIEWS = Object.freeze(['links', 'wrap', 'numbers', 'highlight']);

/** The extensions of Markdown files (Features/NotepadFiles.cs offers the same in the Open and Save dialogs). */
const MARKDOWN_FILE = /\.(md|markdown)$/i;

/**
 * One of a page's view switches: as the page set it, else as the Notepad had it (the carried ones), else its default.
 * @param {Partial<NotepadPage> | null | undefined} page
 * @param {Partial<NotepadState>} notepad
 * @param {ViewSwitch} what
 */
export const viewOf = (page, notepad, what) =>
  page?.[what] ?? (what === MARKDOWN ? undefined : notepad[what]) ?? VIEW_DEFAULTS[what];

/** Whether a file is Markdown, by its name's extension. @param {string} path */
export const isMarkdownFile = path => MARKDOWN_FILE.test(path.split(/[\\/]/).pop() ?? '');

/**
 * A page's Markdown switch once it's opened from or saved to `path`: on for a Markdown file, else as it was.
 * @param {boolean | undefined} markdown
 * @param {string} path
 */
export const markdownForFile = (markdown, path) => isMarkdownFile(path) || markdown;
