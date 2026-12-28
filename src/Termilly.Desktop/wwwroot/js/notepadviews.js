// @ts-check
// A Notepad page's view switches (its toolbar, js/notepad.js): what each is while the page has never set it, the
// Markdown toolbar a page gets from the file it's opened from or saved to, and its view (Markdown, Split or Source).

/** @typedef {import('./store.js').NotepadPage} NotepadPage */
/** @typedef {import('./store.js').NotepadState} NotepadState */

/** A page's view switches, and what each is while the page has never set it. */
export const VIEW_DEFAULTS = Object.freeze({ links: true, wrap: true, numbers: false, highlight: false, markdown: false });
/** @typedef {keyof typeof VIEW_DEFAULTS} ViewSwitch */

/**
 * The Markdown toolbar's switch, the page's own: never taken from the Notepad, so a new page starts without the toolbar
 * unless its file is Markdown.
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
 * A page's Markdown toolbar once it's opened from or saved to `path`: on for a Markdown file it wasn't in before, else
 * as it was, so saving again never brings back a toolbar that was hidden.
 * @param {boolean | undefined} markdown
 * @param {string} path
 * @param {string | null} [before] the file it was in
 */
export const markdownForFile = (markdown, path, before) => (path !== before && isMarkdownFile(path)) || markdown;

/**
 * How a page shows: its Markdown (Source), the Markdown beside the page as it reads (Split), or only the page
 * as it reads (Rich: a preview until the page can be written in there).
 */
export const MD_VIEW = Object.freeze({ source: 'source', split: 'split', rich: 'rich' });
/** @typedef {typeof MD_VIEW[keyof typeof MD_VIEW]} MdView */
const MD_VIEWS = Object.freeze(Object.values(MD_VIEW));

/**
 * A page's view: as the page set it, else Source; the Markdown toolbar shown or hidden doesn't change it.
 * @param {Partial<NotepadPage> | null | undefined} page
 * @returns {MdView}
 */
export function mdViewOf(page) {
  const kept = /** @type {MdView} */ (page?.mdView);
  return MD_VIEWS.includes(kept) ? kept : MD_VIEW.source;
}

/**
 * Whether a page is written as Markdown, so the Markdown keys work in it: its toolbar shows, it's shown as it reads, or
 * its file is Markdown.
 * @param {Partial<NotepadPage> | null | undefined} page
 */
export const isMarkdownPage = page =>
  !!page && (!!page.markdown || mdViewOf(page) !== MD_VIEW.source || isMarkdownFile(page.path ?? ''));

/**
 * Sets a page's Markdown view (the view switch); anything that isn't a view leaves it as it was.
 * @param {NotepadPage} page
 * @param {string} view
 */
export function setMdView(page, view) {
  if (MD_VIEWS.includes(/** @type {MdView} */ (view))) page.mdView = view;
}

/**
 * Shows a Markdown page as Preview (a file opened from the Files panel is there to be read); other pages keep theirs.
 * @param {NotepadPage} page
 */
export function previewWhenMarkdown(page) {
  if (page.markdown) setMdView(page, MD_VIEW.rich);
}
