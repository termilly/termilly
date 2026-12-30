// @ts-check
// The Chat view's feed fades out at its top while there are lines above, so they don't end in a hard edge
// (css/statusbar.css). It belongs to the feed: with the workspaces' bar over the chat both start lower.

const LINES_ABOVE = 'lines-above';

/**
 * Follows whether a feed has lines above, on `wrap`, the box around it (the feed's own content is drawn anew).
 * @param {HTMLElement} feed
 * @param {HTMLElement} wrap
 */
export function wireFeedFade(feed, wrap) {
  let above = false;
  feed.addEventListener('scroll', () => {
    // A scroll comes every frame: the page is touched only when this changes.
    if (above === feed.scrollTop > 0) return;
    above = !above;
    wrap.classList.toggle(LINES_ABOVE, above);
  }, { passive: true });
}
