// @ts-check
// A Markdown page's views in the Notepad (js/notepad.js): Source (its Markdown in the text box), Split (the Markdown
// beside the page as it reads, one over the other when there's no room side by side) and Rich (only the page as it
// reads, written in there: js/notepadrich.js). The page is drawn with markdownHtml (js/markdown.js) again a moment
// after typing stops; in Split the two sides scroll roughly together. Links open in the browser on a click, in Rich
// too (its words are changed with Ctrl+K, the arrows, or by dragging over them).

import { markdownHtml, LINK_HREF } from './markdown.js';
import { MD_VIEW } from './notepadviews.js';
import { targetOf } from './dom.js';

/** @typedef {import('./notepadviews.js').MdView} MdView */

/** How long after the last key the page is drawn again: soon enough to follow, without redrawing on every key. */
export const PREVIEW_DELAY_MS = 150;
/** Narrower than this, Split puts the Markdown over the page instead of beside it. */
export const SPLIT_SIDE_BY_SIDE_PX = 560;
/** On the Notepad's body: which view shows (css/notepadmd.css), and Split one over the other. */
const VIEW_CLASS = Object.freeze({ [MD_VIEW.source]: 'md-source', [MD_VIEW.split]: 'md-split', [MD_VIEW.rich]: 'md-rich' });
const STACKED_CLASS = 'md-stacked';
/** The view switch's buttons carry their view here. */
const VIEW_ATTR = 'data-md-view';

/**
 * The view switch's buttons, 16px at a 1px line on the pixel grid: a frame with lines of text (Markdown), a frame
 * split down the middle (Split) and a frame with a grid (Source). Narrow, the switch shows these instead of its words.
 */
const VIEW_BUTTONS = Object.freeze([
  { view: MD_VIEW.rich, label: 'Markdown', title: 'Markdown: the page as it reads',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11"/><path d="M3.5 5.5h6M3.5 8.5h9M3.5 10.5h7"/></svg>' },
  { view: MD_VIEW.split, label: 'Split', title: 'Split: the Markdown and the page as it reads',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11"/><path d="M8.5 2.5v11M3.5 5.5h3M3.5 7.5h3M10.5 5.5h2M10.5 7.5h2"/></svg>' },
  { view: MD_VIEW.source, label: 'Source', title: 'Source: the Markdown',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11"/><path d="M6.5 4.5v7M9.5 4.5v7M4.5 6.5h7M4.5 9.5h7"/></svg>' },
]);

/** The view switch, as mock-up A has it: words, icons when narrow (css/notepadmd.css). */
export const viewSwitchHtml = () => `<span class="seg np-views" role="group" aria-label="View">${VIEW_BUTTONS.map(b =>
  `<button ${VIEW_ATTR}="${b.view}" title="${b.title}" aria-label="${b.label}">${b.icon}<span class="np-view-word">${b.label}</span></button>`).join('')}</span>`;

/**
 * Where to scroll one side to so it's as far through as the other: by how far through each one is.
 * @param {{ scrollTop: number, scrollHeight: number, clientHeight: number }} from the side scrolled
 * @param {{ scrollHeight: number, clientHeight: number }} to the other
 */
export function scrollInStep(from, to) {
  const fromRoom = from.scrollHeight - from.clientHeight;
  const toRoom = to.scrollHeight - to.clientHeight;
  if (fromRoom <= 0 || toRoom <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, from.scrollTop / fromRoom)) * toRoom);
}

/**
 * Draws a page's Markdown: now (a page shown, a view picked), or soon (while typing: once, a moment after the last key).
 * @param {(html: string) => void} draw
 * @param {{ set: (run: () => void, ms: number) => unknown, clear: (handle: unknown) => void }} timer
 */
export function previewDrawer(draw, timer) {
  /** @type {unknown} */
  let waiting = null;
  const cancel = () => {
    if (waiting !== null) timer.clear(waiting);
    waiting = null;
  };
  return {
    /** @param {string} text */
    now(text) {
      cancel();
      draw(markdownHtml(text));
    },
    /** @param {() => string} text read when it's drawn, so the last key's text shows */
    soon(text) {
      cancel();
      waiting = timer.set(() => {
        waiting = null;
        draw(markdownHtml(text()));
      }, PREVIEW_DELAY_MS);
    },
    cancel,
  };
}

/**
 * Keeps two scrolling boxes roughly together: scrolling one scrolls the other. Where this code puts a box itself (to
 * follow the other, after the page is drawn again, a page's place restored) is kept, and the scroll event that finds
 * the box there is this code's own, not the user's, so it isn't passed back: a redraw never moves the Markdown.
 * @param {HTMLElement} a
 * @param {HTMLElement} b
 * @param {() => boolean} on
 */
function scrollTogether(a, b, on) {
  /** @type {Map<HTMLElement, number>} */
  const placed = new Map();
  const put = (/** @type {HTMLElement} */ el, /** @type {number} */ top) => {
    el.scrollTop = top;
    placed.set(el, el.scrollTop);
  };
  const follow = (/** @type {HTMLElement} */ from, /** @type {HTMLElement} */ to) => {
    const ours = placed.get(from) === from.scrollTop;
    placed.delete(from);
    if (ours || !on()) return;
    put(to, scrollInStep(from, to));
  };
  a.addEventListener('scroll', () => follow(a, b), { passive: true });
  b.addEventListener('scroll', () => follow(b, a), { passive: true });
  return {
    /** The second box brought in step with the first (when they're together). */
    align: () => { if (on()) put(b, scrollInStep(a, b)); },
    /** The first box put where it was left, as this code's own scroll. @param {number} top */
    restore: top => put(a, top),
  };
}

/**
 * The view switch pressed on `view`, and the body showing it.
 * @param {HTMLElement} bar
 * @param {HTMLElement} body
 * @param {MdView} view
 */
function showView(bar, body, view) {
  for (const button of bar.querySelectorAll(`[${VIEW_ATTR}]`)) {
    const on = button.getAttribute(VIEW_ATTR) === view;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
  }
  for (const [v, cls] of Object.entries(VIEW_CLASS)) body.classList.toggle(cls, v === view);
}

/** How long Rich waits before opening a clicked link, for a second click that makes it a double-click (ms). */
const DOUBLE_CLICK_MS = 300;

/**
 * Links in the page as it reads open in the browser on a click, in Split and in Rich alike. In Rich, where the words
 * can be changed, a double-click (selecting a word), Shift+click (extending a selection) and a drag over them don't
 * open it; so a click there opens it a moment later, unless a second click came. Ctrl+click opens it at once.
 * @param {HTMLElement} preview @param {() => boolean} writtenIn @param {(url: string) => void} openUrl
 */
function openLinks(preview, writtenIn, openUrl) {
  let pending = 0;
  preview.addEventListener('click', e => {
    const link = targetOf(e).closest(`[${LINK_HREF}]`);
    window.clearTimeout(pending);
    if (!link) return;
    e.preventDefault();
    const open = () => {
      if (preview.ownerDocument.getSelection()?.isCollapsed !== false) openUrl(/** @type {string} */ (link.getAttribute(LINK_HREF)));
    };
    if (!writtenIn() || e.ctrlKey || e.metaKey) return open();
    if (e.shiftKey || e.detail > 1) return;
    pending = window.setTimeout(open, DOUBLE_CLICK_MS);
  });
}

/**
 * The views around the Notepad's text box. `body` holds the editor and the preview, `bar` the view switch.
 * `markdown` says whether the page shown is Markdown, `view` and `setView` its view, `openUrl` opens a link; `rich`
 * writes in the preview while Rich shows.
 * @param {{ body: HTMLElement, area: HTMLTextAreaElement, preview: HTMLElement, bar: HTMLElement,
 *   markdown: () => boolean, view: () => MdView, setView: (view: MdView) => void, openUrl: (url: string) => void,
 *   rich: { show: (text: string, caret: number, page: unknown) => void, off: () => void, focus: () => void },
 *   page: () => unknown }} o
 */
export function padPreview(o) {
  const { body, area, preview, bar } = o;
  const shown = () => (o.markdown() ? o.view() : MD_VIEW.source);
  const together = scrollTogether(area, preview, () => shown() === MD_VIEW.split);
  // Drawn again, the page may be taller or shorter: Split puts it back in step with the Markdown.
  const drawer = previewDrawer(html => {
    preview.innerHTML = html;
    together.align();
  }, { set: (run, ms) => window.setTimeout(run, ms), clear: handle => window.clearTimeout(/** @type {number} */ (handle)) });
  // Added at the row's end, leaving what else the row holds (its formatting tools) in place.
  bar.insertAdjacentHTML('beforeend', viewSwitchHtml());
  bar.addEventListener('click', e => {
    const button = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${VIEW_ATTR}]`));
    const view = /** @type {MdView | undefined} */ (button?.getAttribute(VIEW_ATTR) ?? undefined);
    if (view) o.setView(view);
  });
  openLinks(preview, () => shown() === MD_VIEW.rich, o.openUrl);
  area.addEventListener('input', () => { if (shown() !== MD_VIEW.source) drawer.soon(() => area.value); });
  new ResizeObserver(() => {
    body.classList.toggle(STACKED_CLASS, body.clientWidth < SPLIT_SIDE_BY_SIDE_PX);
    together.align();
  }).observe(body);
  return {
    /**
     * A page shown, or its view changed: the switch set, the views shown, the page drawn as it reads. A page shown
     * gives `sourceScroll`, where its Markdown was left: put back once the views are laid out as they'll show (a stacked
     * Split gives the Markdown less room than Source), then Split follows it rather than moving it.
     * @param {{ sourceScroll?: number }} [options]
     */
    refresh({ sourceScroll } = {}) {
      const view = shown();
      bar.hidden = !o.markdown();
      showView(bar, body, view);
      preview.hidden = view === MD_VIEW.source;
      if (view === MD_VIEW.rich) {
        drawer.cancel();
        o.rich.show(area.value, area.selectionStart, o.page());
      } else {
        o.rich.off();
        if (preview.hidden) drawer.cancel();
        else drawer.now(area.value);
      }
      if (sourceScroll === undefined) return;
      together.restore(sourceScroll);
      together.align();
    },
    /** The caret into this view: the text box, or the page as it reads (where it was left) when only that shows. */
    focus: () => (shown() === MD_VIEW.rich ? o.rich.focus() : area.focus()),
  };
}
