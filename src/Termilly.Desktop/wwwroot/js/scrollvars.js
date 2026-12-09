// The terminal's scrollbar colours as page variables, so views drawn over a terminal (the compact view) scroll with
// the same thumb as xterm draws in the Native view.

/** The page variables, named once for terminals.js and statusbar.css. */
export const SCROLL_VAR = Object.freeze({
  thumb: '--term-scroll-thumb',
  hover: '--term-scroll-hover',
  active: '--term-scroll-active',
  width: '--term-scroll-width',
});

/**
 * @param {{ scrollbarSliderBackground?: string, scrollbarSliderHoverBackground?: string,
 *   scrollbarSliderActiveBackground?: string }} theme xterm's theme
 * @param {number} widthPx the scrollbar's width, xterm's overview ruler's
 * @returns {Record<string, string>} each variable's value; a colour is empty where the theme has none
 */
export const scrollbarVars = (theme, widthPx) => ({
  [SCROLL_VAR.thumb]: theme.scrollbarSliderBackground ?? '',
  [SCROLL_VAR.hover]: theme.scrollbarSliderHoverBackground ?? '',
  [SCROLL_VAR.active]: theme.scrollbarSliderActiveBackground ?? '',
  [SCROLL_VAR.width]: `${widthPx}px`,
});
