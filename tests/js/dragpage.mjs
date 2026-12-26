// A page to drag the title bar's buttons on (src/Termilly.Desktop/wwwroot/js/toolbar.js and what drags its groups), on
// top of domstub.mjs: a window of 1200 by 800 with a title bar, a strip on each other edge and the Quick bar's row. The
// groups have the boxes the stylesheets would give them wherever they are, so a drag lands as it does on the screen.
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const page = /** @type {any} */ (globalThis.document);
const view = /** @type {any} */ (globalThis.window);
/** @type {Record<string, Array<(e: any) => void>>} */
const windowHears = {};
view.addEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { (windowHears[type] ??= []).push(fn); };
view.removeEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { windowHears[type] = (windowHears[type] ?? []).filter(f => f !== fn); };
/** @param {string} type @param {Record<string, unknown>} e */
const hear = (type, e) => { for (const fn of windowHears[type] ?? []) fn({ type, target: { closest: () => null }, preventDefault() {}, stopPropagation() {}, ...e }); };
const attributes = new Set();
page.body.hasAttribute = (/** @type {string} */ name) => attributes.has(name);
page.body.toggleAttribute = (/** @type {string} */ name, /** @type {boolean} */ on) => (on ? attributes.add(name) : attributes.delete(name));

export const WINDOW = Object.freeze({ width: 1200, height: 800 });
/** @param {number} left @param {number} top @param {number} width @param {number} height */
export const boxOf = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

const titlebar = page.getElementById('titlebar');
const leftHome = page.querySelector('#titlebar .tb-left');
const home = page.querySelector('#titlebar .tb-right');
leftHome.parentElement = titlebar;
leftHome.querySelector('.brand').after = (/** @type {any[]} */ ...els) => leftHome.append(...els);
const strips = ['left', 'right', 'bottom'].map(side => Object.assign(page.createElement('div'), { dataset: { side }, clientWidth: WINDOW.width, clientHeight: WINDOW.height }));
page.querySelectorAll = (/** @type {string} */ sel) => (sel === '.bar-dock' ? strips : []);
export const groups = { terminal: page.querySelector('#terminal-tools'), main: page.querySelector('#main-tools') };

export const { state } = await import(`${js}/store.js`);
export const { initToolbar } = await import(`${js}/toolbar.js`);
const { strip: quickBarRow } = await import(`${js}/quickbar.js`);
await import(`${js}/quickbardrag.js`);
const { initTitleBarHover } = await import(`${js}/titlebarhover.js`);

const list = () => made.find((/** @type {any} */ el) => el.className.split(' ').includes('titlebar-tools-list'));
/** Whether a group is in the open form's list. @param {any} group */
export const inForm = group => !!list()?.children.includes(group);
/** What's in a form's list, in order. */
export const formOrder = () => list().children.filter((/** @type {any} */ el) => Object.values(groups).includes(el));

/** Where the title bar's two ends and the search box are, and how thick a group and long a button is (px). */
const LEFT_HOME = boxOf(0, 0, 500, 40), HOME = boxOf(700, 0, 400, 40), SEARCH = boxOf(500, 6, 200, 28), AFTER_NAME = 100;
const THICK = 40, BUTTON = 30;
const lengthOf = (/** @type {any} */ group) => BUTTON * (group === groups.terminal ? 3 : 10);
const shiftOf = (/** @type {any} */ group) => Number(/\((-?\d+)px\)/.exec(group.style.transform)?.[1] ?? 0);

/** A group's box where it is now: beside those before it, moved as its transform says. @param {any} group */
function groupBox(group) {
  const parent = group.parentElement;
  if (inForm(group)) return boxOf(0, 0, 0, 0);
  const among = parent.children.filter((/** @type {any} */ el) => Object.values(groups).includes(el));
  const sum = (/** @type {any[]} */ els) => els.reduce((n, el) => n + lengthOf(el), 0);
  const along = sum(among.slice(0, among.indexOf(group))) + shiftOf(group), length = lengthOf(group);
  if (parent === home) return boxOf(HOME.right - sum(among) + along, 0, length, THICK);
  if (parent === leftHome) return boxOf(AFTER_NAME + along, 0, length, THICK);
  if (parent.dataset.side === 'bottom') return boxOf(along, WINDOW.height - THICK, length, THICK);
  return boxOf(parent.dataset.side === 'left' ? 0 : WINDOW.width - THICK, along, THICK, length);
}

/** The form's box now, and the Quick bar's row's: a test puts its own. */
export const screen = { form: () => boxOf(0, 0, 0, 0), row: () => boxOf(0, 0, 0, 0) };

/**
 * The page as set up, the groups where the places say.
 * @param {Record<string, unknown>} settings of the interface
 * @param {{ main?: object, terminal?: object, order?: string[] }} [places]
 */
export function setUp(settings, { main = { side: 'top' }, terminal = { side: 'top' }, order = ['terminal', 'rest'] } = {}) {
  Object.assign(globalThis, { innerWidth: WINDOW.width, innerHeight: WINDOW.height });
  titlebar.getBoundingClientRect = () => screen.form();
  home.getBoundingClientRect = () => HOME;
  leftHome.getBoundingClientRect = () => LEFT_HOME;
  page.querySelector('#search-button').getBoundingClientRect = () => SEARCH;
  quickBarRow.getBoundingClientRect = () => screen.row();
  for (const group of Object.values(groups)) group.getBoundingClientRect = () => groupBox(group);
  screen.form = screen.row = () => boxOf(0, 0, 0, 0);
  state.sidebar.open = true;
  Object.assign(state, { toolbar: main, toolPlaces: { terminal }, toolOrder: order, quickBar: [] });
  state.settings.interface = { ...state.settings.interface, layout: 'normal', hideTitleBar: true, toolbarStyle: 'icon', toolbarForm: 'bar', windowStatusBar: false, ...settings };
  initTitleBarHover();
  initToolbar();
}

const logo = () => made.find((/** @type {any} */ el) => el.className === 'titlebar-icon');
/** Whether the toolbar the logo opens is open. */
export const isOpen = () => page.body.dataset.titlebar === 'down';
/** Opens it from the logo, not open yet. */
export function openFromLogo() {
  if (isOpen()) logo().dispatch('click', { detail: 1 });
  logo().dispatch('click', { detail: 1 });
}

/** Opens it from the status bar's logo. */
export const openFromStatusBar = () => made.find((/** @type {any} */ el) => el.className === 'sb-item sb-app').dispatch('click', { detail: 1 });

/** Where the groups are kept, and in which order. */
export const kept = () => structuredClone({ main: state.toolbar, terminal: state.toolPlaces.terminal, order: state.toolOrder });

/**
 * Holds a group by its button at `index`, by the middle of it or where `press` says.
 * @param {any} group @param {number} index
 * @param {{ inForm?: ReturnType<typeof boxOf>, press?: number[] }} [at] the button's box in a form
 */
export function hold(group, index, { inForm: formBox = boxOf(60, 200, 60, 50), press } = {}) {
  const box = () => {
    if (inForm(group)) return formBox;
    const g = groupBox(group);
    return g.width > g.height ? boxOf(g.left + index * BUTTON, g.top, BUTTON, THICK) : boxOf(g.left, g.top + index * BUTTON, THICK, BUTTON);
  };
  const button = { id: 'held-button', dataset: {}, title: 'Held', querySelector: () => null, getBoundingClientRect: box };
  const b = box();
  const [clientX, clientY] = press ?? [b.left + b.width / 2, b.top + b.height / 2];
  group.dispatch('pointerdown', { button: 0, pointerId: 1, clientX, clientY, target: { closest: () => button } });
  const at = (/** @type {string} */ type) => (/** @type {number} */ x, /** @type {number} */ y) => hear(type, { clientX: x, clientY: y });
  return {
    from: [clientX, clientY],
    move: at('pointermove'),
    up: at('pointerup'),
    cancel: at('pointercancel'),
    /** Over each point, and let go at the last. @param {number[][]} points */
    along(...points) {
      for (const [x, y] of points) this.move(x, y);
      const [x, y] = points[points.length - 1];
      this.up(x, y);
    },
    /** How far its middle is from a point (px). @param {number} x @param {number} y */
    off(x, y) { const now = box(); return [now.left + now.width / 2 - x, now.top + now.height / 2 - y]; },
  };
}
