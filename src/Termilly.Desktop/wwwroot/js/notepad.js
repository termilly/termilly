// @ts-check
// The Notepad (the title bar's button, or Ctrl+Shift+M): pages for writing things down, in a panel docked on the
// right that stays as workspaces change. Pages are kept with the workspaces (encrypted with them) until closed; Save
// writes one to a text file and Open brings one in (Features/Notepad.cs). A terminal's right-click menu copies text
// here.

import { PAGE, HOST } from './protocol.js';
import { send, onHost, platform, PLATFORM } from './host.js';
import { state, persist as saveState, newId, on, emit, EVENTS } from './store.js';
import { stripBar } from './panes.js';
import { addPanel } from './panelplaces.js';
import { escapeHtml, ICONS } from './ui.js';
import { byId, find, targetOf, onMiddleClick, WORKSPACE_ID, DOCK_GRIP, PANEL_HEAD } from './dom.js';
import { showMenu, SEPARATOR } from './popups.js';
import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { padLinks } from './notepadlinks.js';
import { KEY_ID } from './keymap.js';
import { copyOut as copyFrom, textBoxMenu } from './textmenu.js';
import { dockPanel } from './dockpanel.js';
import { NOTEPAD_DOCK, TODO_DOCK } from './sidebardock.js';
import { padView, NP_FONT, wireSpot } from './notepadview.js';
import { addToTodoItem } from './todomenu.js';
import { fileStartItems, workspaceOfPath } from './teamstartentry.js';
import { VIEW_DEFAULTS, CARRIED_VIEWS, viewOf, markdownForFile, isMarkdownPage, mdViewOf, setMdView, MD_VIEW, previewWhenMarkdown } from './notepadviews.js';
import { LF, CRLF, pageOfFile, unsaved, asSaved, readAgain, putCaretOn } from './notepadfiles.js';
import { padPreview } from './notepadpreview.js';
import { formatRow } from './notepadformat.js';
import { menuButtonHtml, wireTitleMenu } from './titlepins.js';
import { registerTool, lentTool, showHere, takeOut, placeTool } from './workspacetools.js';
import { placeEntries, sendEntry, wireWidth, WIDTH_HTML } from './workspacetoolmenu.js';
import { TOOL } from './workspacetoolrules.js';
import { registerWindow, WINDOW } from './windowlist.js';
import { RichEditor, askLinkAddress } from './notepadrich.js';

/** @typedef {import('./store.js').NotepadPage} NotepadPage */
/** @typedef {import('./notepadviews.js').ViewSwitch} ViewSwitch */

/** What the Notepad's buttons do (data-np). */
const NOTEPAD_ACTION = Object.freeze({
  newPage: 'new', open: 'open', save: 'save', saveAs: 'saveAs',
  links: 'links', wrap: 'wrap', numbers: 'numbers', highlight: 'highlight', markdown: 'markdown', detach: 'detach', close: 'close',
});
/** The name a new page gets, numbered. */
const PAGE_NAME = 'Note';
/** Saves the pages, and tells what shows one elsewhere (beside a chat, js/focussidesmore.js). */
function persist() {
  saveState();
  emit(EVENTS.notepad);
}

/** The menu entry that copies text here, on a terminal's right-click menu. */
const COPY_LABEL = 'Copy to Notepad';
const NEW_PAGE_LABEL = 'New page';
/** Its keys while it has the focus; the toggle is Termilly's own shortcut too (main.js). */
export const NOTEPAD_KEY = Object.freeze({ save: 'KeyS', open: 'KeyO' });
/**
 * The header's tools, 16px at a 1px line on the pixel grid: a page with a +, an open folder, a disk (save), a disk
 * with a pen (save as), a chain (links on or off), a line that wraps (word wrap), numbered
 * lines (line numbers), a marked line between two others (the caret's line) and an M with a down arrow in a frame
 * (the Markdown toolbar).
 */
const TOOL_ICONS = Object.freeze({
  newPage: '<svg viewBox="0 0 100 100"><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M24 13L62 13L62 14L63 14L63 15L64 15L64 16L65 16L65 17L66 17L66 18L67 18L67 19L68 19L68 20L69 20L69 21L70 21L70 22L71 22L71 23L72 23L72 24L73 24L73 25L74 25L74 26L75 26L75 27L76 27L76 28L77 28L77 29L78 29L78 30L79 30L79 31L80 31L80 32L81 32L81 45L82 45L82 46L84 46L84 47L86 47L86 48L87 48L87 49L89 49L89 50L90 50L90 51L91 51L91 52L92 52L92 53L93 53L93 54L94 54L94 55L95 55L95 57L96 57L96 58L97 58L97 60L98 60L98 63L99 63L99 67L100 67L100 77L99 77L99 81L98 81L98 83L97 83L97 85L96 85L96 87L95 87L95 88L94 88L94 90L93 90L93 91L92 91L92 92L91 92L91 93L90 93L90 94L88 94L88 95L87 95L87 96L85 96L85 97L83 97L83 98L81 98L81 99L77 99L77 100L67 100L67 99L63 99L63 98L60 98L60 97L58 97L58 96L57 96L57 95L55 95L55 94L54 94L54 93L53 93L53 92L52 92L52 91L51 91L51 90L50 90L50 89L49 89L49 88L28 88L28 87L24 87L24 86L22 86L22 85L21 85L21 83L20 83L20 82L19 82L19 18L20 18L20 16L21 16L21 15L22 15L22 14L24 14ZM26 19L26 20L25 20L25 80L26 80L26 81L45 81L45 78L44 78L44 66L45 66L45 62L46 62L46 60L47 60L47 58L48 58L48 56L49 56L49 55L50 55L50 54L51 54L51 53L52 53L52 52L53 52L53 51L54 51L54 50L55 50L55 49L56 49L56 48L58 48L58 47L60 47L60 46L62 46L62 45L66 45L66 44L75 44L75 38L57 38L57 37L56 37L56 19ZM64 24L63 24L63 31L70 31L70 30L69 30L69 29L68 29L68 28L67 28L67 27L66 27L66 26L65 26L65 25L64 25ZM67 50L67 51L64 51L64 52L62 52L62 53L60 53L60 54L59 54L59 55L57 55L57 56L56 56L56 57L55 57L55 59L54 59L54 60L53 60L53 62L52 62L52 64L51 64L51 67L50 67L50 77L51 77L51 80L52 80L52 82L53 82L53 84L54 84L54 85L55 85L55 86L56 86L56 87L57 87L57 88L58 88L58 89L59 89L59 90L60 90L60 91L62 91L62 92L65 92L65 93L69 93L69 94L75 94L75 93L79 93L79 92L82 92L82 91L83 91L83 90L85 90L85 89L86 89L86 88L87 88L87 87L88 87L88 86L89 86L89 85L90 85L90 83L91 83L91 82L92 82L92 79L93 79L93 75L94 75L94 69L93 69L93 65L92 65L92 62L91 62L91 60L90 60L90 59L89 59L89 58L88 58L88 57L87 57L87 56L86 56L86 55L85 55L85 54L84 54L84 53L82 53L82 52L80 52L80 51L77 51L77 50ZM69 56L75 56L75 69L88 69L88 75L75 75L75 88L69 88L69 75L56 75L56 69L69 69Z"/></svg>',
  open: '<svg viewBox="0 0 16 16"><path d="M1.5 13.5v-10h4l1.5 1.5h6.5v2"/><path d="M1.5 13.5l2-6h11.5l-2 6z"/></svg>',
  save: ICONS.save,
  saveAs: '<svg viewBox="0 0 16 16"><path d="M7.5 13.5h-5v-11h9l2 2v3"/><path d="M5.5 2.5v3h5v-3M4.5 13.5v-4h3"/><path d="M9.5 14.5v-2l4-4 2 2-4 4z"/></svg>',
  links: ICONS.link,
  wrap: '<svg viewBox="0 0 16 16"><path d="M1.5 3.5h13M1.5 7.5h10a2 2 0 0 1 0 4h-3M1.5 11.5h4"/><path d="M10 9.5l-2 2 2 2"/></svg>',
  numbers: '<svg viewBox="0 0 16 16"><path d="M2.5 2.5h1v4M2 6.5h2M1.5 9.5h2v1.5h-2v1.5h2M6.5 4.5h8M6.5 8.5h8M6.5 12.5h8"/></svg>',
  highlight: '<svg viewBox="0 0 16 16"><path d="M1.5 2.5h13M1.5 13.5h13"/><rect x="1.5" y="6.5" width="13" height="3"/></svg>',
  markdown: '<svg viewBox="0 0 16 16"><rect x="1.5" y="3.5" width="13" height="9"/><path d="M3.5 10.5v-4l2 2 2-2v4M11.5 6.5v4M9.5 8.5l2 2 2-2"/></svg>',
});
/** Said when an edit in Rich would reach into a part it shows but can't write back. */
const KEPT_IN_SOURCE = 'That part can only be edited in Source';
/** Its window when it's in one of its own (js/windows.js), and that window's title. */
const WINDOW_KEY = 'notepad';
const NAME = 'Notepad';
/** Its button that moves it into a window of its own (in that window, the window's Return takes it back). */
const DETACH_BUTTON = Object.freeze({ icon: ICONS.detach, title: 'Detach to a window' });
/** What its requests to the host start with. */
const REQUEST = 'np';

const panel = document.createElement('aside');
panel.className = 'notepad-panel';
panel.hidden = true;
panel.innerHTML = `
  <div class="${DOCK_GRIP}" title="Drag to resize"></div>
  <div class="files-head">
    <span class="title-icon np-icon"></span>
    <span class="title-menu"><span class="files-title">Notepad</span>${menuButtonHtml('Notepad menu')}</span>
    <span class="files-tools">
      ${WIDTH_HTML}
      <button class="pane-btn" data-np="${NOTEPAD_ACTION.newPage}" title="New page">${TOOL_ICONS.newPage}</button>
      <span class="np-sep"></span>
      <button class="pane-btn" data-np="${NOTEPAD_ACTION.detach}" title="${DETACH_BUTTON.title}">${DETACH_BUTTON.icon}</button>
      <button class="pane-btn" data-np="${NOTEPAD_ACTION.close}" title="Close (Ctrl+Shift+M)">${ICONS.closeWindow}</button>
    </span>
  </div>
  <div class="pv-tabs np-tabs" role="tablist"></div>
  <div class="np-toolbar files-tools">
    <button class="pane-btn" data-np="${NOTEPAD_ACTION.open}" title="Open a text file (Ctrl+O)">${TOOL_ICONS.open}</button>
    <button class="pane-btn" data-np="${NOTEPAD_ACTION.save}" title="Save (Ctrl+S)">${TOOL_ICONS.save}</button>
    <button class="pane-btn" data-np="${NOTEPAD_ACTION.saveAs}" title="Save as (Ctrl+Shift+S)">${TOOL_ICONS.saveAs}</button>
    <span class="np-sep"></span>
    <button class="pane-btn np-toggle" data-np="${NOTEPAD_ACTION.links}" title="Links: paths and web addresses, Ctrl+click to open (off: plain text)">${TOOL_ICONS.links}</button>
    <button class="pane-btn np-toggle" data-np="${NOTEPAD_ACTION.wrap}" title="Word wrap">${TOOL_ICONS.wrap}</button>
    <button class="pane-btn np-toggle" data-np="${NOTEPAD_ACTION.numbers}" title="Line numbers">${TOOL_ICONS.numbers}</button>
    <button class="pane-btn np-toggle" data-np="${NOTEPAD_ACTION.highlight}" title="Highlight the caret's line">${TOOL_ICONS.highlight}</button>
    <span class="np-sep"></span>
    <button class="pane-btn np-toggle" data-np="${NOTEPAD_ACTION.markdown}" title="Markdown toolbar">${TOOL_ICONS.markdown}</button>
  </div>
  <div class="np-mdbar files-tools" hidden></div>
  <div class="np-body"><div class="np-editor"><textarea class="np-text" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off"></textarea>
    <div class="np-empty" hidden><p>No pages</p><span class="np-empty-actions">
      <button class="btn primary" data-np="${NOTEPAD_ACTION.newPage}">New page</button>
      <button class="btn" data-np="${NOTEPAD_ACTION.open}">Open a file</button></span></div></div>
    <div class="np-preview gh-md" tabindex="0" hidden></div></div>
  <div class="np-status" hidden></div>`;
byId(WORKSPACE_ID).append(panel);
const tabsEl = find(panel, '.np-tabs');
/** Its header: its title bar in a window of its own, and what drags it out into one. */
const head = find(panel, PANEL_HEAD);
const area = /** @type {HTMLTextAreaElement} */ (find(panel, '.np-text'));
/** What the Notepad shows with no pages: New page and Open a file. */
const emptyEl = find(panel, '.np-empty');
// < and > scroll the tabs when they don't fit, as a tab group's do.
const tabBar = stripBar(tabsEl);
tabBar.classList.add('np-tabbar');
const editor = find(panel, '.np-editor');
/** The page's own toolbar, under the tabs: its file, and how it shows. */
const toolbar = find(panel, '.np-toolbar');
toolbar.before(tabBar);
/**
 * One of the page's view switches (links, word wrap, line numbers, the caret's line, the Markdown toolbar): as the page set it,
 * else as the Notepad had it (js/notepadviews.js), else its default.
 * @param {ViewSwitch} what
 */
const viewOn = what => viewOf(activePage(), state.notepad, what);
const linksOn = () => viewOn(NOTEPAD_ACTION.links);
const wrapOn = () => viewOn(NOTEPAD_ACTION.wrap);
const links = padLinks(area, () => linksOn() && !panel.hidden);
const view = padView(area, find(panel, '.np-status'), {
  size: () => state.notepad.fontSize ?? NP_FONT.default,
  setSize: px => { state.notepad.fontSize = px; persist(); },
  numbers: () => viewOn(NOTEPAD_ACTION.numbers),
  highlight: () => viewOn(NOTEPAD_ACTION.highlight),
});
/** The Markdown toolbar, under the page's own: the formatting tools. */
const mdBar = find(panel, '.np-mdbar');
const previewEl = find(panel, '.np-preview');
wireSpot(previewEl, false);
/** The Rich view: the page as it reads, written in; each change becomes the page's text, as typing in the box does. */
const rich = new RichEditor(previewEl, {
  onEdit: text => {
    area.value = text;
    textChanged();
  },
  askAddress: askLinkAddress,
  onRefused: () => showToast({ text: KEPT_IN_SOURCE }),
  now: () => performance.now(),
});
const preview = padPreview({
  body: find(panel, '.np-body'), area, preview: previewEl, bar: toolbar, rich,
  page: () => activePage(),
  view: () => mdViewOf(activePage()),
  setView: mdView => {
    const page = activePage();
    if (!page) return;
    // Leaving Rich, the Markdown's caret goes where Rich's was, and into sight.
    const caret = rich.sourceCaret();
    setMdView(page, mdView);
    if (caret !== null && mdView !== MD_VIEW.rich) keepCaret(page, caret);
    persist();
    applyView();
    if (caret !== null && mdView !== MD_VIEW.rich) view.revealCaret();
    focusPage();
  },
  openUrl: url => send(PAGE.openUrl, { url }),
});
/** The caret into the page shown: its text box, or the page as it reads when only that shows. */
const focusPage = () => preview.focus();
const mdBarOn = () => !!activePage() && viewOn(NOTEPAD_ACTION.markdown);
/** The formatting tools in the Markdown toolbar: for the page's Markdown, or for the page as it reads in Rich. */
const format = formatRow(area, mdBar, { toolbar: mdBarOn, keys: () => isMarkdownPage(activePage()) }, { target: rich, on: () => rich.active });

/**
 * A page's caret at a place in its text (from Rich), in the text box too.
 * @param {NotepadPage} page @param {number} at
 */
function keepCaret(page, at) {
  page.caret = at;
  page.caretEnd = at;
  area.setSelectionRange(at, at);
}
const button = byId('notepad-button');
// Its title bar starts with the toolbar button's icon, as a window's does.
find(panel, '.np-icon').innerHTML = /** @type {Element} */ (button.firstElementChild).outerHTML;

/** Saves waiting for the host: the page and the text sent, by request. */
/** @type {Map<string, { id: string, text: string }>} */
const saving = new Map();

const pages = () => state.notepad.pages;
const activePage = () => pages().find(p => p.id === state.notepad.activeId) ?? null;
/** @param {string} path */
const fileName = path => path.split(/[\\/]/).pop() || path;

/** A new page, numbered after the others, shown. */
function newPage(text = '') {
  const used = new Set(pages().map(p => p.name));
  let n = 1;
  while (used.has(`${PAGE_NAME} ${n}`)) n++;
  /** @type {NotepadPage} */
  const page = { id: newId('n'), name: `${PAGE_NAME} ${n}`, text };
  pages().push(page);
  state.notepad.activeId = page.id;
  return page;
}

// ---- Drawing ----

function renderTabs() {
  tabsEl.innerHTML = pages().map(p => `
    <span class="pv-tab${p.id === state.notepad.activeId ? ' on' : ''}${unsaved(p) ? ' changed' : ''}" role="tab" aria-selected="${p.id === state.notepad.activeId}" data-page="${p.id}"
      title="${escapeHtml(p.path ? `${p.path}${unsaved(p) ? ' (not saved)' : ''}` : p.name)}"><span class="pv-tab-name">${escapeHtml(p.name)}${unsaved(p) ? '*' : ''}</span><button class="pv-tab-close" data-page-close="${p.id}" title="Close" aria-label="Close">${ICONS.close}</button></span>`).join('');
}

/** Draws the tabs and shows the page picked in the text box. */
function render() {
  renderTabs();
  const page = activePage();
  // On a workspace's page it's named by the page, as its row in the sidebar.
  titleEl.textContent = lentTool(TOOL.notepad) ? page?.name ?? NAME : NAME;
  area.value = page?.text ?? '';
  area.disabled = !page;
  area.hidden = !page;
  toolbar.hidden = !page;
  tabBar.hidden = !page;
  emptyEl.hidden = !!page;
  if (page) area.setSelectionRange(page.caret ?? 0, page.caretEnd ?? page.caret ?? 0);
  applyView();
  view.refresh();
  tabsEl.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/**
 * The page's view as it's set (links or plain text, word wrap, line numbers, its caret's line, Source, Split or
 * Preview): the switches pressed or not, the page drawn again, scrolled to where it was left.
 */
function applyView() {
  editor.classList.toggle('with-links', linksOn());
  area.wrap = wrapOn() ? 'soft' : 'off';
  editor.classList.toggle('nowrap', !wrapOn());
  editor.classList.toggle('markdown', viewOn(NOTEPAD_ACTION.markdown));
  for (const what of /** @type {ViewSwitch[]} */ (Object.keys(VIEW_DEFAULTS))) {
    find(panel, `[data-np="${what}"]`).setAttribute('aria-pressed', String(viewOn(what)));
  }
  // Before the views are laid out, so the room they get is what they'll keep.
  mdBar.hidden = !mdBarOn();
  links.refresh();
  view.refresh();
  // Where the page was left, put back before Split follows it (the text box hidden in Preview kept no place of its own).
  preview.refresh({ sourceScroll: activePage()?.scroll ?? 0 });
  // After the row is shown, so what fits in it is measured.
  format.refresh();
}

/**
 * Turns one of the page's view switches on or off, for that page.
 * @param {ViewSwitch} what
 */
function toggleView(what) {
  const page = activePage();
  if (!page) return;
  page[what] = !viewOn(what);
  persist();
  applyView();
  focusPage();
}

/**
 * Opens the Notepad on its page (New page and Open a file when it has none), with the caret in it unless `quiet`;
 * in its own window if it was in one when it closed, unless `here` (on its way into one already).
 * @param {{ quiet?: boolean, here?: boolean }} [options]
 */
function show({ quiet = false, here = false } = {}) {
  takeOut(TOOL.notepad);
  if (!activePage()) state.notepad.activeId = pages()[0]?.id ?? null;
  const reopens = dock.reopensWindowed(here);
  dock.setOpen(true);
  render();
  if (reopens) return dock.reopenWindow();
  if (!quiet) focusMain();
}

/** The focus to the page, or New page when there's none. */
const focusMain = () => (activePage() ? preview : find(panel, `.np-empty [data-np="${NOTEPAD_ACTION.newPage}"]`)).focus();
addPanel({ el: panel, focusFirst: focusMain });

/** The Notepad on or off (the title bar's button, the palette); in a window of its own, that window to the front. */
export const toggleNotepad = () => dock.toggle();
on(EVENTS.toggleNotepad, toggleNotepad);

/** Its handle in a window of its own on Linux: its title, dragged back into the main window (js/panes.js). */
const NOTEPAD_HANDLE = '.files-title';

const dock = dockPanel({
  panel, head, key: WINDOW_KEY, name: NAME, icon: /** @type {Element} */ (button.firstElementChild).outerHTML, handle: NOTEPAD_HANDLE,
  dockVar: NOTEPAD_DOCK, beside: TODO_DOCK, stored: () => state.notepad, button, show, render, focus: focusPage,
  tool: TOOL.notepad, sent: () => pageTool(activePage()),
});

// ---- A page in a workspace (js/workspacetools.js) ----

/** @param {NotepadPage | null | undefined} page */
const pageTool = page => (page ? { kind: TOOL.notepad, page: page.id } : null);
/** @param {string | undefined} id */
const pageOf = id => pages().find(p => p.id === id) ?? null;
const titleEl = find(panel, NOTEPAD_HANDLE);
/** The page the Notepad was at before a workspace showed one of its own. @type {string | null} */
let atBefore = null;

registerTool(TOOL.notepad, {
  label: NAME,
  icon: /** @type {Element} */ (button.firstElementChild).outerHTML,
  name: (_, tool) => pageOf(tool.page)?.name ?? NAME,
  lend(place, _, tool) {
    atBefore = state.notepad.activeId;
    state.notepad.activeId = tool.page ?? null;
    dock.lend(place);
    render();
  },
  giveBack() {
    if (pageOf(atBefore ?? '')) state.notepad.activeId = atBefore;
    dock.giveBack();
    render();
  },
  focus: focusPage,
  isOut: () => dock.isDetached(),
  putAway: () => dock.putAway(),
  openOut(_, tool, at, place) {
    if (pageOf(tool.page)) state.notepad.activeId = tool.page ?? null;
    show({ quiet: true, here: true });
    return dock.detach(at, place);
  },
  // Each page keeps its own place.
  scrollers: () => [],
  still: tool => `<pre class="tool-still">${escapeHtml(pageOf(tool.page)?.text ?? '')}</pre>`,
});
registerWindow(WINDOW.notepad, {
  label: NAME, icon: /** @type {Element} */ (button.firstElementChild).outerHTML,
  isOpen: () => !!state.notepad.open, open: () => dock.showOwn(), close: () => dock.closeOwn(),
});
wireWidth(head, TOOL.notepad);
wireTitleMenu(head, '.title-menu', at => showMenu(placeEntries(TOOL.notepad, () => pageTool(activePage())), at));

/** The Notepad on or off from its shortcut (Ctrl+Shift+M): opened with no pages, it starts one to type into at once. */
export function toggleNotepadFromKeys() {
  if (panel.hidden && !pages().length) {
    newPage();
    persist();
  }
  toggleNotepad();
}

/** Shows the Notepad as it was left (main.js, once the saved state is in). */
export function initNotepad() {
  dock.restorePlace();
  // A workspace that shows a page of it already has it, unless it was in a window of its own.
  if (state.notepad.open && (state.notepad.detached || !lentTool(TOOL.notepad))) show({ quiet: true });
}

// ---- Pages ----

/** @param {string} id */
function pick(id) {
  state.notepad.activeId = id;
  persist();
  render();
  focusPage();
}

/**
 * Closes a page, asking first when its text isn't in a file; closing the last one leaves an empty page.
 * @param {string} id
 */
async function closePage(id) {
  const page = pages().find(p => p.id === id);
  if (!page) return;
  if ((page.path ? unsaved(page) : page.text.trim()) && !await confirmDialog({
    title: `Close ${page.name}?`,
    body: page.path ? 'Its changes aren’t saved.' : 'Its text isn’t saved to a file.',
    confirm: 'Close page',
  })) return;
  const at = pages().indexOf(page);
  // The last one's view switches stay: the next new page starts with them.
  if (pages().length === 1) {
    for (const what of CARRIED_VIEWS) state.notepad[what] = viewOn(what);
  }
  pages().splice(at, 1);
  if (state.notepad.activeId === id) state.notepad.activeId = pages()[Math.min(at, pages().length - 1)]?.id ?? null;
  // The last one leaves the Notepad open with no page: New page and Open a file show instead.
  persist();
  render();
  if (activePage()) focusPage();
}

/**
 * Writes the page to its file, or asks where first (Save as, or a page never saved).
 * @param {boolean} ask
 */
function save(ask) {
  const page = activePage();
  if (!page) return;
  const requestId = newId(REQUEST);
  saving.set(requestId, { id: page.id, text: page.text });
  const crlf = page.path ? !!page.crlf : platform === PLATFORM.windows;
  send(PAGE.notepadSave, { requestId, path: page.path ?? null, name: page.name, text: crlf ? page.text.replaceAll(LF, CRLF) : page.text, ask: ask || !page.path });
}

onHost(HOST.notepadSaved, m => {
  const sent = m.requestId ? saving.get(m.requestId) : null;
  if (m.requestId) saving.delete(m.requestId);
  if (m.error) return showToast({ text: `Not saved: ${m.error}`, state: TOAST.failed });
  const page = pages().find(p => p.id === sent?.id);
  if (!page || !m.path || !sent) return;
  page.markdown = markdownForFile(page.markdown, m.path, page.path);
  if (page.path !== m.path) page.crlf = platform === PLATFORM.windows;
  page.path = m.path;
  page.name = fileName(m.path);
  page.saved = sent.text;
  persist();
  renderTabs();
  if (page === activePage()) applyView();
  showToast({ text: `Saved ${page.name}`, state: TOAST.done });
});

/** Asks the host for a text file to open in a new page. */
const openFile = () => send(PAGE.notepadOpen, { requestId: newId(REQUEST) });

/** The Notepad on screen: opened if it's closed, its window to the front if it has one. */
function bringUp() {
  takeOut(TOOL.notepad);
  if (dock.isDetached()) dock.toFront();
  else if (panel.hidden) show({ quiet: true });
}

/**
 * Shows a page, the Notepad brought up first.
 * @param {string} id
 */
export function showPage(id) {
  if (showHere(TOOL.notepad, (_, tool) => tool.page === id)) return;
  bringUp();
  pick(id);
}

/**
 * A file asked for by its path: what to do instead when it can't be opened, and the workspace its page goes to with the
 * line to show (none: the page shows where the Notepad is).
 * @typedef {{ instead: () => void, ws?: Workspace, line?: number | null }} AskedFile
 */
/** By request id. @type {Map<string, AskedFile>} */
const asked = new Map();

/** @param {string} path @param {AskedFile} file */
function askFor(path, file) {
  const requestId = newId(REQUEST);
  asked.set(requestId, file);
  send(PAGE.notepadOpen, { requestId, path });
}

/**
 * Opens a file in a page, the Notepad shown (the Files panel's double click); a page that has it already is shown.
 * When the Notepad can't open it (too big, not text, gone), `instead` runs in place of a message.
 * @param {string} path
 * @param {() => void} instead
 */
export function openInNotepad(path, instead) {
  const open = pages().find(p => p.path === path);
  if (open) showPage(open.id);
  else askFor(path, { instead });
}

/** A text file clicked in a chat: read again even when a page has it, as the agent may have changed it since. */
on(EVENTS.openFilePage, (/** @type {{ path: string } & AskedFile} */ { path, ...file }) => askFor(path, file));

/**
 * A new page for a file, shown.
 * @param {string} path
 * @param {string} text as the file has it
 */
function filePage(path, text) {
  const page = newPage();
  return Object.assign(page, asSaved(text), { name: fileName(path), path, markdown: markdownForFile(page.markdown, path) });
}

/**
 * Shows a file on a page of a workspace.
 * @param {string} path
 * @param {string} text as the file has it
 * @param {Workspace} ws
 * @param {number | null} line
 */
function showInWorkspace(path, text, ws, line) {
  const before = state.notepad.activeId;
  let page = pageOfFile(pages(), path);
  const changed = !!page && readAgain(page, text);
  if (!page) {
    page = filePage(path, text);
    previewWhenMarkdown(page);
    // The page the Notepad is at stays its own: this one is the workspace's.
    if (pages().some(p => p.id === before)) state.notepad.activeId = before;
  }
  if (line) putCaretOn(page, line);
  persist();
  // One closed meanwhile has no page to give, nor does a tmux window's, which isn't saved.
  if (ws.tmux || !state.workspaces.includes(ws)) showPage(page.id);
  else placeTool({ kind: TOOL.notepad, page: page.id }, ws);
  if (page !== activePage()) return;
  if (changed || line) render();
  if (line && mdViewOf(page) !== MD_VIEW.rich) view.revealCaret();
}

onHost(HOST.notepadOpened, m => {
  const file = m.requestId ? asked.get(m.requestId) : undefined;
  if (m.requestId) asked.delete(m.requestId);
  if (m.error) return file ? file.instead() : showToast({ text: m.error, state: TOAST.failed });
  if (!m.path || m.text == null) return;
  if (file?.ws) return showInWorkspace(m.path, m.text, file.ws, file.line ?? null);
  const open = pages().find(p => p.path === m.path);
  if (open) return showPage(open.id);
  // Asked for from the Files panel, the Notepad may be closed or behind (from its own Open it's on screen already).
  bringUp();
  const page = filePage(m.path, m.text);
  // Only the Files panel's opens have an `instead`: the Notepad's own Open keeps the page's usual view.
  if (file) previewWhenMarkdown(page);
  persist();
  render();
  focusPage();
});

/** @param {string} text */
const copyOut = text => copyFrom(text, NAME);

// ---- Copying text here (a terminal's right-click menu) ----

/**
 * Adds text at the end of a page (a new one when `id` is null) and shows it, leaving the focus where it is.
 * @param {string | null} id
 * @param {string} text
 */
function copyHere(id, text) {
  const inWorkspace = !!id && lentTool(TOOL.notepad)?.tool.page === id;
  if (!inWorkspace) takeOut(TOOL.notepad);
  const page = (id && pages().find(p => p.id === id)) || newPage();
  page.text = page.text && !page.text.endsWith(LF) ? `${page.text}${LF}${text}` : `${page.text}${text}`;
  state.notepad.activeId = page.id;
  persist();
  if (inWorkspace) render();
  else show({ quiet: true });
  area.scrollTop = area.scrollHeight;
}

/**
 * The right-click menu's Copy to Notepad for some text: straight into a new page when there's none, else a choice of
 * the pages (or a new one).
 * @param {string} text
 * @param {string} [label] its wording (the Clipboard's says Paste: the text is already copied)
 * @returns {import('./popups.js').MenuItem}
 */
export function copyToNotepadItem(text, label = COPY_LABEL) {
  if (!pages().length) return { label, icon: ICONS.note, action: () => copyHere(null, text) };
  return {
    label, icon: ICONS.note,
    submenu: () => [...pages().map(p => ({ label: p.name, action: () => copyHere(p.id, text) })), SEPARATOR, { label: NEW_PAGE_LABEL, action: () => copyHere(null, text) }],
  };
}

/** The most a page that reports are added to keeps: the oldest go off its end. */
const MAX_REPORT_PAGE = 200000;

/**
 * Adds text to the top of the page with this name (a new one when there's none), without taking the focus or moving the
 * caret of someone typing in it. Schedules' reports come here.
 * @param {string} name
 * @param {string} text
 */
export function addToPage(name, text) {
  let page = pages().find(p => p.name === name);
  if (!page) {
    const active = state.notepad.activeId;
    page = newPage();
    page.name = name;
    state.notepad.activeId = active ?? page.id;
  }
  const shown = page === activePage();
  const { selectionStart, selectionEnd, scrollTop } = area;
  const added = page.text ? `${text}${LF}` : text;
  page.text = `${added}${page.text}`.slice(0, MAX_REPORT_PAGE);
  persist();
  render();
  if (shown) {
    area.setSelectionRange(selectionStart + added.length, selectionEnd + added.length);
    area.scrollTop = scrollTop;
  }
}

// ---- Pages changed by agents (js/notepadagent.js) ----

/** The pages, in their tabs' order. */
export const notepadPages = () => pages();

/**
 * A new page with this name and text, at the end of the tabs. Shown (the Notepad opened on it, the focus left where it is)
 * when `open`, else the page shown stays.
 * @param {string} name
 * @param {string} text
 * @param {boolean} open
 */
export function addNamedPage(name, text, open) {
  if (open) takeOut(TOOL.notepad);
  const active = state.notepad.activeId;
  const page = newPage(text.replaceAll(CRLF, LF));
  page.name = name;
  if (!open) state.notepad.activeId = active ?? page.id;
  persist();
  if (open) show({ quiet: true });
  else render();
  return page;
}

on(EVENTS.newNotepadPage, (/** @type {{ name: string, text: string }} */ { name, text }) => addNamedPage(name, text, true));

/**
 * Changes a page's text or name, drawn again without taking the focus or moving the caret of someone typing in it.
 * @param {NotepadPage} page
 * @param {{ text?: string, name?: string, before?: number }} change before: how much text went in ahead of the caret
 */
export function changePage(page, { text, name, before = 0 }) {
  const shown = page === activePage();
  const { selectionStart, selectionEnd, scrollTop } = area;
  if (text !== undefined) page.text = text.replaceAll(CRLF, LF);
  if (name !== undefined) page.name = name;
  persist();
  render();
  if (shown && text !== undefined) {
    const at = (/** @type {number} */ n) => Math.min(page.text.length, n + before);
    area.setSelectionRange(at(selectionStart), at(selectionEnd));
    area.scrollTop = scrollTop;
  }
}

/** The Clipboard's wording for it: a clip is already copied, it's pasted there. */
export const PASTE_TO_NOTEPAD = 'Paste to Notepad';

/** What Add to To do list takes from the page: the selection, or the line the caret is on. */
function selectedOrLine() {
  const { value, selectionStart: start, selectionEnd: end } = area;
  if (start !== end) return value.slice(start, end);
  const from = value.lastIndexOf(LF, start - 1) + 1;
  const to = value.indexOf(LF, start);
  return value.slice(from, to < 0 ? value.length : to);
}

// ---- Wiring ----

area.addEventListener('contextmenu', e => textBoxMenu(e, area, NAME, [addToTodoItem(selectedOrLine())]));

// Where each page was left (scrolled to, the caret), kept with it so a restart comes back there.
area.addEventListener('scroll', () => {
  const page = activePage();
  if (!page || page.scroll === area.scrollTop) return;
  page.scroll = area.scrollTop;
  persist();
});
for (const kind of ['keyup', 'mouseup', 'select']) {
  area.addEventListener(kind, () => {
    const page = activePage();
    if (!page || (page.caret === area.selectionStart && page.caretEnd === area.selectionEnd)) return;
    page.caret = area.selectionStart;
    page.caretEnd = area.selectionEnd;
    persist();
  });
}

/** The page's text taken from the text box, after typing there or in Rich. */
function textChanged() {
  const page = activePage();
  if (!page) return;
  const was = unsaved(page);
  page.text = area.value;
  persist();
  links.edited();
  if (unsaved(page) !== was) renderTabs();
}

area.addEventListener('input', textChanged);
// Where Rich's caret was, kept with the page as the text box's is, once the focus leaves it (a tab picked, the app left).
previewEl.addEventListener('focusout', () => {
  const page = activePage();
  const caret = rich.sourceCaret();
  if (!page || caret === null || (page.caret === caret && page.caretEnd === caret)) return;
  keepCaret(page, caret);
  persist();
});

panel.addEventListener('click', e => {
  const target = targetOf(e);
  const closing = /** @type {HTMLElement | null} */ (target.closest('[data-page-close]'));
  if (closing) return void closePage(/** @type {string} */ (closing.dataset.pageClose));
  const tab = /** @type {HTMLElement | null} */ (target.closest('[data-page]'));
  if (tab) return pick(/** @type {string} */ (tab.dataset.page));
  const action = /** @type {HTMLElement | null} */ (target.closest('[data-np]'));
  switch (action?.dataset.np) {
    case NOTEPAD_ACTION.newPage: newPage(); persist(); render(); area.focus(); break;
    case NOTEPAD_ACTION.open: openFile(); break;
    case NOTEPAD_ACTION.save: save(false); break;
    case NOTEPAD_ACTION.saveAs: save(true); break;
    case NOTEPAD_ACTION.links:
    case NOTEPAD_ACTION.wrap:
    case NOTEPAD_ACTION.numbers:
    case NOTEPAD_ACTION.highlight:
    case NOTEPAD_ACTION.markdown: toggleView(/** @type {ViewSwitch} */ (action?.dataset.np)); break;
    case NOTEPAD_ACTION.detach: dock.detach(); break;
    case NOTEPAD_ACTION.close: dock.hide(); break;
    default: break;
  }
});

onMiddleClick(tabsEl, e => {
  const tab = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-page]'));
  if (tab) closePage(/** @type {string} */ (tab.dataset.page));
});

// A tab's right-click menu: its file's path to the clipboard (a page never saved has none).
tabsEl.addEventListener('contextmenu', e => {
  const tab = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-page]'));
  const page = tab && pages().find(p => p.id === tab.dataset.page);
  if (!page) return;
  e.preventDefault();
  showMenu(pageMenu(page), { x: e.clientX, y: e.clientY });
});

/**
 * A tab's menu: a team run on its Markdown file (in the workspace the file is in), and its path.
 * @param {NotepadPage} page
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function pageMenu(page) {
  const path = page.path;
  return [
    ...fileStartItems(path, path ? workspaceOfPath(path) : null),
    {
      label: 'Copy path', icon: ICONS.copy, disabled: !path, title: path ? path : 'Not saved to a file yet',
      action: () => {
        copyOut(/** @type {string} */ (path));
        showToast({ text: `Copied ${path}` });
      },
    },
    sendEntry(pageTool(page)),
  ];
}

// Its own keys while it has the focus (Termilly's shortcuts leave text boxes alone): save, open, back to the terminal.
panel.addEventListener('keydown', e => {
  const ctrl = e.ctrlKey && !e.altKey;
  if (view.sizeKey(e)) { /* the text's size: Ctrl+= - 0 */ }
  else if (ctrl && e.code === NOTEPAD_KEY.save) save(e.shiftKey);
  else if (ctrl && !e.shiftKey && e.code === NOTEPAD_KEY.open) openFile();
  else if (!dock.closeKeys(e, KEY_ID.notepad)) return;
  e.preventDefault();
  e.stopPropagation();
});

button.addEventListener('click', () => toggleNotepad());
