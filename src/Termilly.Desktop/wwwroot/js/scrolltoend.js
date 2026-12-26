// @ts-check
// Scroll to end: a round button with an arrow down onto a line, at the bottom middle of a terminal, or of its Termilly
// view's feed, that shows while the pointer is in its bottom third and it's scrolled up from its end. A click scrolls it
// to the end. Already at the end, there's nothing to show; higher up, it stays out of the way of the output being read.

/** The button's class, and the class that shows it (css/panes.css). */
const BUTTON = 'scroll-to-end';
const SHOWN = 'shown';
/**
 * An arrow down onto a line (to the end), drawn pixel by pixel at 16 px (research/mockups/scroll-to-end, C): the stem a
 * column, the arrowhead and the line runs along pixel rows, their ends square.
 */
export const SCROLL_TO_END_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path stroke-linecap="butt" '
  + 'd="M7.5 2v8M4 6.5h1M10 6.5h1M5 7.5h1M9 7.5h1M6 8.5h1M8 8.5h1M3 12.5h9"/></svg>';
const LABEL = 'Scroll to end';
/** Within this many pixels of its end, a feed is at its end. */
const END_SLACK_PX = 2;
/** The pointer is near the end below this share of the host's height, from its top: its bottom third. */
const NEAR_END_FROM = 2 / 3;

/**
 * Whether the pointer is in the bottom third of `host`.
 * @param {HTMLElement} host
 * @param {MouseEvent} e
 */
const nearEnd = (host, e) => {
  const box = host.getBoundingClientRect();
  // In Focus the feed goes on under the prompt box, by a margin less than none: its end is over the box.
  const under = Math.min(0, parseFloat(getComputedStyle(host).marginBottom) || 0);
  return e.clientY >= box.top + (box.bottom + under - box.top) * NEAR_END_FROM;
};

/**
 * Whether the terminal shows rows above its end (its view is above the bottom of its buffer).
 * @param {{ viewportY: number, baseY: number }} buffer xterm's active buffer
 */
export const scrolledUp = buffer => buffer.viewportY < buffer.baseY;

/**
 * Whether the feed's end is out of sight.
 * @param {{ scrollTop: number, scrollHeight: number, clientHeight: number }} feed
 */
export const feedScrolledUp = feed => feed.scrollHeight - feed.clientHeight - feed.scrollTop > END_SLACK_PX;

/**
 * The button in `host`, shown while the pointer is in its bottom third and `isUp()`; a click runs `toEnd`. Returns what checks
 * again whether it shows (after a scroll).
 * @param {HTMLElement} host
 * @param {() => boolean} isUp
 * @param {() => void} toEnd
 */
function addButton(host, isUp, toEnd) {
  const button = host.ownerDocument.createElement('button');
  button.className = BUTTON;
  button.type = 'button';
  button.title = LABEL;
  button.setAttribute('aria-label', LABEL);
  button.tabIndex = -1;
  button.innerHTML = SCROLL_TO_END_ICON;
  host.append(button);
  let near = false;
  const update = () => button.classList.toggle(SHOWN, near && isUp());
  host.addEventListener('mousemove', (/** @type {MouseEvent} */ e) => { near = nearEnd(host, e); update(); });
  host.addEventListener('mouseleave', () => { near = false; update(); });
  // Not a press on what's under it: no selection starts, and the focus stays where it is.
  button.addEventListener('mousedown', (/** @type {MouseEvent} */ e) => { e.preventDefault(); e.stopPropagation(); });
  button.addEventListener('click', () => {
    toEnd();
    update();
  });
  return update;
}

/**
 * Adds the button to an opened terminal.
 * @param {any} term xterm, opened
 */
export function wireScrollToEnd(term) {
  const update = addButton(/** @type {HTMLElement} */ (term.element), () => scrolledUp(term.buffer.active), () => {
    term.scrollToBottom();
    term.focus();
  });
  term.onScroll(update);
  term.buffer.onBufferChange(update);
}

/**
 * Adds the button to the Chat view's feed, in `wrap`, the box around it (the feed's own content is drawn anew).
 * @param {HTMLElement} feed
 * @param {HTMLElement} wrap
 */
export function wireFeedScrollToEnd(feed, wrap) {
  const update = addButton(wrap, () => feedScrolledUp(feed), () => { feed.scrollTop = feed.scrollHeight - feed.clientHeight; });
  feed.addEventListener('scroll', update, { passive: true });
}
