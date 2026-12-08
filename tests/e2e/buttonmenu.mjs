// The right-click menu on Minimal's buttons, as the e2e tests drive it (minimal.e2e.mjs, minimal-strip.e2e.mjs).

export const PIN = 'Pin to the Quick bar';
export const UNPIN = 'Unpin from the Quick bar';
export const IN_STRIP = 'Buttons in the strip';
export const IN_DOCK = 'Buttons in a floating dock';
export const PLACES = [IN_STRIP, IN_DOCK];

/** Right-clicks the middle of what the selector names, as a mouse would. */
export const rightClick = (app, selector) => app.eval((t, selector) => {
  const el = globalThis.document.querySelector(selector);
  const box = el.getBoundingClientRect();
  el.dispatchEvent(new globalThis.MouseEvent('contextmenu', { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, button: 2, bubbles: true, cancelable: true }));
}, selector);

/** The open menus' row names, in order. */
export const menuLabels = app => app.eval(t => t.$$('.context-menu .menu-label').map(el => el.textContent));

export const menuCount = app => app.eval(t => t.$$('.context-menu').length);

/** Clicks the open menu's row of that name. */
export const pick = (app, label) => app.eval((t, label) => {
  const row = t.$$('.context-menu .menu-row').find(el => el.querySelector('.menu-label').textContent === label);
  if (!row) throw new Error(`no "${label}" in the menu`);
  row.click();
}, label);

/** The names of the buttons on Minimal's Quick bar, none while it's hidden. */
export const quickNames = app => app.eval(() => {
  const bar = globalThis.document.getElementById('title-quick-bar');
  if (globalThis.getComputedStyle(bar).display === 'none') return [];
  return [...bar.querySelectorAll('.qb-btn')].map(el => el.title);
});
