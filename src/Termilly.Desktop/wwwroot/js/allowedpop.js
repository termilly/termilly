// @ts-check
// The list under the header's "Allows everything" mark: what the terminal's agent was allowed without asking
// (js/allowedlist.js), the newest first, and the button that turns it off.

import { on, EVENTS } from './store.js';
import { openPopover, closePopover, isOpen } from './popups.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { timeAgo } from './util.js';
import { toolName } from './agentline.js';
import { allowedOf, KEPT_ALLOWED } from './allowedlist.js';
import { setAllowEverything } from './alloweverything.js';

const TITLE = 'Allowed without asking';
const NONE = 'Nothing yet';
/** An agent's permission with no tool named. */
const SOMETHING = 'A command';
/** What turns it off: a team member's is its whole run's. */
const OFF = Object.freeze({ terminal: 'Turn off', run: 'Turn off for the whole run' });
const LIST = '.al-list';
const TURN_OFF = '[data-allow-off]';

const pop = document.createElement('section');
pop.className = 'popover al-pop';
pop.hidden = true;
pop.setAttribute('aria-label', TITLE);

/** The terminal the list is open for. @type {Tab | null} */
let shown = null;

/** @param {import('./allowedlist.js').Allowed} item */
function rowHtml({ tool, what, at }) {
  const name = tool ? toolName(tool) : SOMETHING;
  return `<li title="${escapeHtml(what ?? name)}"><b>${escapeHtml(name)}</b><code>${escapeHtml(what ?? '')}</code><time>${escapeHtml(timeAgo(at))}</time></li>`;
}

/** @param {Tab} tab */
function fill(tab) {
  const { count, items } = allowedOf(tab);
  const top = pop.querySelector(LIST)?.scrollTop ?? 0;
  const some = count > items.length ? `Last ${KEPT_ALLOWED} of ${count}` : String(count);
  pop.innerHTML = `<header><b>${TITLE}</b><span>${some}</span></header>
    ${items.length ? `<ul class="al-list">${[...items].reverse().map(rowHtml).join('')}</ul>` : `<p>${NONE}</p>`}
    <footer><button type="button" class="btn small" data-allow-off>${tab.team ? OFF.run : OFF.terminal}</button></footer>`;
  const list = pop.querySelector(LIST);
  if (list) list.scrollTop = top;
}

/**
 * Opens the terminal's list under the mark, or closes it when it's open there.
 * @param {Tab} tab
 * @param {HTMLElement} mark
 */
export function toggleAllowed(tab, mark) {
  if (isOpen(pop)) {
    const same = shown === tab;
    closePopover(pop);
    if (same) return;
  }
  shown = tab;
  fill(tab);
  openPopover(pop, mark, { dynamic: true, onClose: () => { shown = null; } });
}

pop.addEventListener('click', e => {
  const tab = shown;
  if (!tab || !targetOf(e).closest(TURN_OFF)) return;
  closePopover(pop);
  setAllowEverything(tab, false);
});

on(EVENTS.allowed, (/** @type {Tab} */ tab) => { if (tab === shown && isOpen(pop)) fill(tab); });
