// @ts-check
// A Markdown page's views in the Notepad (js/notepad.js): Source (its Markdown in the text box), Split (the Markdown
// beside the page as it reads, one over the other when there's no room side by side) and Rich (only the page as it
// reads; for now a preview that can't be typed in). The page is drawn with markdownHtml (js/markdown.js) again a moment
// after typing stops; in Split the two sides scroll roughly together. Links open in the browser on a click.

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
 * The view switch's buttons, 16px at a 1px line on the pixel grid: a frame with a grid (Source), a frame split down
 * the middle (Split) and a frame with lines of text (Rich). Narrow, the switch shows these instead of its words.
 */
const VIEW_BUTTONS = Object.freeze([
  { view: MD_VIEW.source, label: 'Source', title: 'Source: the Markdown',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11"/><path d="M6.5 4.5v7M9.5 4.5v7M4.5 6.5h7M4.5 9.5h7"/></svg>' },
  { view: MD_VIEW.split, label: 'Split', title: 'Split: the Markdown and the page as it reads',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11"/><path d="M8.5 2.5v11M3.5 5.5h3M3.5 7.5h3M10.5 5.5h2M10.5 7.5h2"/></svg>' },
  { view: MD_VIEW.rich, label: 'Preview', title: 'Preview: the page as it reads',
    icon: '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11"/><path d="M3.5 5.5h6M3.5 8.5h9M3.5 10.5h7"/></svg>' },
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
 * Keeps two scrolling boxes roughly together: scrolling one scrolls the other, and the scroll that causes isn't
 * passed back.
 * @param {HTMLElement} a
 * @param {HTMLElement} b
 * @param {() => boolean} on
 */
function scrollTogether(a, b, on) {
  /** @type {HTMLElement | null} */
  let steered = null;
  const follow = (/** @type {HTMLElement} */ from, /** @type {HTMLElement} */ to) => {
    if (steered === from) return void (steered = null);
    if (!on()) return;
    const top = scrollInStep(from, to);
    if (Math.abs(to.scrollTop - top) < 1) return;
    steered = to;
    to.scrollTop = top;
  };
  a.addEventListener('scroll', () => follow(a, b), { passive: true });
  b.addEventListener('scroll', () => follow(b, a), { passive: true });
}

/**
 * The views around the Notepad's text box. `body` holds the editor and the preview, `bar` the view switch.
 * `markdown` says whether the page shown is Markdown, `view` and `setView` its view, `openUrl` opens a link.
 * @param {{ body: HTMLElement, area: HTMLTextAreaElement, preview: HTMLElement, bar: HTMLElement,
 *   markdown: () => boolean, view: () => MdView, setView: (view: MdView) => void, openUrl: (url: string) => void }} o
 */
export function padPreview(o) {
  const { body, area, preview, bar } = o;
  const drawer = previewDrawer(html => { preview.innerHTML = html; }, {
    set: (run, ms) => window.setTimeout(run, ms), clear: handle => window.clearTimeout(/** @type {number} */ (handle)),
  });
  const shown = () => (o.markdown() ? o.view() : MD_VIEW.source);
  bar.innerHTML = viewSwitchHtml();
  bar.addEventListener('click', e => {
    const button = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${VIEW_ATTR}]`));
    const view = /** @type {MdView | undefined} */ (button?.getAttribute(VIEW_ATTR) ?? undefined);
    if (view) o.setView(view);
  });
  preview.addEventListener('click', e => {
    const link = targetOf(e).closest(`[${LINK_HREF}]`);
    if (!link) return;
    e.preventDefault();
    o.openUrl(/** @type {string} */ (link.getAttribute(LINK_HREF)));
  });
  area.addEventListener('input', () => { if (shown() !== MD_VIEW.source) drawer.soon(() => area.value); });
  scrollTogether(area, preview, () => shown() === MD_VIEW.split);
  new ResizeObserver(() => body.classList.toggle(STACKED_CLASS, body.clientWidth < SPLIT_SIDE_BY_SIDE_PX)).observe(body);
  return {
    /** A page shown, or its view changed: the switch set, the views shown and the page drawn as it reads. */
    refresh() {
      const view = shown();
      bar.hidden = !o.markdown();
      for (const button of bar.querySelectorAll(`[${VIEW_ATTR}]`)) {
        const on = button.getAttribute(VIEW_ATTR) === view;
        button.classList.toggle('on', on);
        button.setAttribute('aria-pressed', String(on));
      }
      for (const [v, cls] of Object.entries(VIEW_CLASS)) body.classList.toggle(cls, v === view);
      preview.hidden = view === MD_VIEW.source;
      if (preview.hidden) return void drawer.cancel();
      drawer.now(area.value);
      if (view === MD_VIEW.split) preview.scrollTop = scrollInStep(area, preview);
    },
    /** What takes the caret in this view: the text box, or the page as it reads when only that shows. */
    focusTarget: () => (shown() === MD_VIEW.rich ? preview : area),
  };
}
