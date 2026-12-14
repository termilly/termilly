// @ts-check
// The width of a line, as a CSS length (--hairline): what a 1px border comes out as on this display. The page draws many
// lines as boxes, gaps and shadows (the lines between panels, a toolbar's separators, a focus ring). At 125%, 150% or
// 175% a 1px box lands on one or two device pixels depending on where it sits, and a 1px shadow blurs over two, while a
// border always gets whole pixels. Drawn --hairline wide, they match the borders beside them at every scale. It follows
// a window moved to a screen with another scale, in every window of the app.

import { inEachDocument } from './windows.js';
import { STYLE } from './htmlinline.js';

/**
 * A 1px border's width at a display scale, in CSS pixels: the device pixels Chromium gives it (whole ones, at least
 * one), back in CSS pixels.
 * @param {number} scale the window's devicePixelRatio
 */
export const hairlineAt = scale => Math.max(1, Math.floor(scale)) / scale;

/**
 * The rule that gives a window its line width. A style sheet of the window's own, not its root's style attribute: a
 * detached window takes the main window's root attributes as they change (windows.js), and may be on a screen with
 * another scale. `html:root` outweighs base.css's `:root` 1px.
 * @param {number} scale
 */
export const hairlineRule = scale => `html:root { --hairline: ${hairlineAt(scale)}px; }`;

/**
 * Keeps a document's --hairline right for its window's scale, now and after each change.
 * @param {Document} doc
 */
function follow(doc) {
  const win = doc.defaultView;
  if (!win) return;
  const sheet = doc.createElement(STYLE);
  doc.head.append(sheet);
  const set = () => { sheet.textContent = hairlineRule(win.devicePixelRatio); };
  // A resolution query matches only the scale it names: a new one is asked for after each change.
  const watch = () => win.matchMedia(`(resolution: ${win.devicePixelRatio}dppx)`).addEventListener('change', () => {
    set();
    watch();
  }, { once: true });
  set();
  watch();
}

inEachDocument(follow);
