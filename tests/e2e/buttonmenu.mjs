// The toolbar's right-click menu (js/toolbarmenu.js), as the e2e tests drive it (minimal.e2e.mjs, minimal-strip.e2e.mjs,
// toolbar-groups.e2e.mjs).

export const PIN = 'Pin to the Quick bar';
export const UNPIN = 'Unpin from the Quick bar';
export const IN_STRIP = 'Buttons in the strip';
export const IN_DOCK = 'Buttons in a floating dock';
/** Its row that opens where Minimal's buttons are, and its rows after Pin or Unpin, the same in every view. */
export const MINIMAL_BUTTONS = 'Minimal’s buttons';
export const TOOLBAR_ROWS = ['Normal', 'Minimal', 'Title bar', MINIMAL_BUTTONS, 'Quick bar in Minimal'];

/** Longer than the dock's slide (ms). */
const SLID_MS = 400;

/**
 * Right-clicks the middle of what the selector names, as a mouse would: it fails when a mouse couldn't reach it there
 * (hidden, covered, or in the tucked dock).
 */
export const rightClick = (app, selector) => app.eval((t, selector) => {
  const el = globalThis.document.querySelector(selector);
  const box = el.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const hit = globalThis.document.elementFromPoint(x, y);
  if (!el.contains(hit)) throw new Error(`${selector} can't be reached by the mouse`);
  hit.dispatchEvent(new globalThis.MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true }));
}, selector);

/** Moves the pointer to a point, as the mouse would. */
export const pointTo = (app, x, y) => app.eval((t, x, y) => {
  const target = globalThis.document.elementFromPoint(x, y) ?? globalThis.document.body;
  for (const type of ['pointermove', 'mousemove']) {
    const Ev = type === 'pointermove' ? globalThis.PointerEvent : globalThis.MouseEvent;
    target.dispatchEvent(new Ev(type, { clientX: x, clientY: y, bubbles: true }));
  }
}, x, y);

/** Brings the hidden dock back from the edge it's on, and waits until it has slid in. */
export const wakeDock = async app => {
  const at = await app.eval(() => {
    const dock = globalThis.document.getElementById('dock');
    const box = dock.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return { top: { x, y: 4 }, bottom: { x, y: globalThis.innerHeight - 4 }, left: { x: 4, y }, right: { x: globalThis.innerWidth - 4, y } }[dock.dataset.side];
  });
  await pointTo(app, at.x, at.y);
  await app.waitFor('#dock:not(.tucked)');
  await new Promise(resolve => setTimeout(resolve, SLID_MS));
};

/**
 * Runs a test's steps and puts back what they may change, passed or not, since the later tests share the app: the Quick
 * bar's buttons, the dock's edge and hiding, Minimal's settings, the strip's width and any open menu.
 */
export const keepingSetup = async (app, run) => {
  const was = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { minimalButtons = null, minimalQuickBar = true } = state.settings.interface;
    return { quickBar: state.quickBar, dock: state.dock, settings: { minimalButtons, minimalQuickBar } };
  });
  try {
    await run();
  } finally {
    await app.eval(async (t, was) => {
      const { state, persist } = await t.import('store.js');
      (await t.import('popups.js')).closeAll();
      globalThis.document.getElementById('titlebar').style.width = '';
      state.quickBar.splice(0, state.quickBar.length, ...was.quickBar);
      state.dock = was.dock;
      persist();
      (await t.import('quickbar.js')).renderQuickBar();
      (await t.import('preferences.js')).updateSettings('interface', was.settings);
    }, was);
  }
};

/** The open menus' row names, in order. */
export const menuLabels = app => app.eval(t => t.$$('.context-menu .menu-label').map(el => el.textContent));

export const menuCount = app => app.eval(t => t.$$('.context-menu').length);

/** Clicks the open menu's row of that name. */
export const pick = (app, label) => app.eval((t, label) => {
  const row = t.$$('.context-menu .menu-row').find(el => el.querySelector('.menu-label').textContent === label);
  if (!row) throw new Error(`no "${label}" in the menu`);
  row.click();
}, label);

/** Opens Minimal's buttons in the open menu, and clicks its row of that name. */
export const pickPlace = async (app, label) => {
  await pick(app, MINIMAL_BUTTONS);
  await pick(app, label);
};

/** The names of the buttons on Minimal's Quick bar, none while it's hidden. */
export const quickNames = app => app.eval(() => {
  const bar = globalThis.document.getElementById('title-quick-bar');
  if (globalThis.getComputedStyle(bar).display === 'none') return [];
  return [...bar.querySelectorAll('.qb-btn')].map(el => el.title);
});
