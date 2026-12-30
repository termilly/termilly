// @ts-check
// Where the strip over a terminal in Focus and Agentic (js/focuslayer.js) stands while there are widgets beside the chat:
// it gives its place to the chat, or is on the title's line. The looks are css/focuschat.css's.

import { isAgenticView } from './workspaceview.js';
import { isMinimal } from './panebar.js';
import { chatSides } from './focussidelayout.js';
import { SIDE_ITEM, sideOf } from './focussiderules.js';

/** A workspace whose strip gives its place to the chat. */
const STRIP_BESIDE = 'strip-beside';
/** One whose strip is on the title's line: beside a terminal the widgets stay where they stood by the chat that started it, which has no strip. */
const STRIP_OVER = 'strip-over';

/**
 * @param {Workspace} ws
 * @param {HTMLElement} el its element
 * @param {Tab | undefined} owner whose widgets show (js/besideowner.js); none while none do
 * @param {boolean} own whether the chat shown is the owner's
 */
export function placeStrip(ws, el, owner, own) {
  // The owner's own chat has no strip: in Agentic never, in Focus while its terminals are listed beside it.
  const gone = !!owner && (isAgenticView(ws) ? !own : !!sideOf(chatSides(owner), SIDE_ITEM.terminals));
  // Minimal's title has no line of its own for it.
  const over = gone && !own && !isMinimal();
  el.classList.toggle(STRIP_BESIDE, gone && own || over);
  el.classList.toggle(STRIP_OVER, over);
}
