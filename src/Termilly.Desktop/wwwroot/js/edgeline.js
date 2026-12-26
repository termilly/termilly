// @ts-check
// The short line on the window's edge that stands for something hidden there: Minimal's dock (js/dock.js) or the title
// bar (js/titlebarhover.js). It turns amber while a terminal needs you.

/** Its class, and while a terminal needs you (css/minimal.css). */
const LINE = 'dock-line';
const NEEDS = 'needs';

/** A line, added to the page hidden. */
export function edgeLine() {
  const line = document.createElement('div');
  line.className = LINE;
  line.hidden = true;
  document.body.append(line);
  return line;
}

/** @param {HTMLElement} line @param {boolean} needed whether any terminal waits for the user */
export const markNeeds = (line, needed) => line.classList.toggle(NEEDS, needed);
