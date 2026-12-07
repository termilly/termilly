// @ts-check
// Resizing Tasks and Activity on a team run's page: their edges (pointer, arrows, double-click) and fitting the saved
// heights to the room there is. How much each part can take is js/teamsizes.js; here it's only put on the page.

import { dragPointer } from './dom.js';
import { scheduleFit } from './terminals.js';
import { TEAM_PART, TEAM_LEAST, resizedHeights, fittedHeights, mostAsks, savedSizes, keepResize, usualSize } from './teamsizes.js';

/** @typedef {import('./teamsizes.js').SizedPart} SizedPart */
/** @typedef {import('./teamsizes.js').PartHeights} PartHeights */

/** Activity's class while it's folded. */
export const FOLDED_CLASS = 'folded';
/** The page's class while it's too short for every part's least. */
const SHORT_CLASS = 'tm-short';
/** How far an arrow key moves an edge, in px. */
const STEP_PX = 16;
/** Which way a key moves an edge: -1 is up. @type {Readonly<Record<string, number>>} */
const KEYS = Object.freeze({ ArrowUp: -1, ArrowDown: 1 });

/** An edge's markup. @param {string} name @param {string} label */
const edgeHtml = (name, label) => `<div class="tm-edge ${name}" role="separator" aria-orientation="horizontal" aria-label="${label}" tabindex="0" hidden></div>`;

/** The edges as the page's markup has them: Tasks' above it and, for a shown terminal, below it; Activity's. */
export const EDGES = Object.freeze({
  tasksTop: edgeHtml('tm-edge-tasks-top', 'Resize Tasks'),
  tasksLow: edgeHtml('tm-edge-tasks-low', 'Resize Tasks'),
  activity: edgeHtml('tm-edge-activity', 'Resize Activity'),
});

/**
 * What's kept per page between draws: whether its view has parts to size, and a drag going on.
 * @typedef {{ sizing: boolean, drag: { before: PartHeights, after: PartHeights } | null, watched: Document | null, observer: ResizeObserver | null }} Sizing
 */
/** @type {WeakMap<Record<string, HTMLElement>, Sizing>} */
const pages = new WeakMap();

/** @param {Record<string, HTMLElement>} p */
function sizingOf(p) {
  let known = pages.get(p);
  if (!known) pages.set(p, known = { sizing: false, drag: null, watched: null, observer: null });
  return known;
}

/** @param {Record<string, HTMLElement>} p */
const isOpen = p => ({ tasks: p.tasks.classList.contains('open'), activity: !p.activity.classList.contains(FOLDED_CLASS) });

/** The parts' heights on the page now. @param {Record<string, HTMLElement>} p @returns {PartHeights} */
const measure = p => ({ map: p.view.offsetHeight, tasks: p.tasks.offsetHeight, activity: p.activity.offsetHeight, terminal: p.terms.hidden ? null : p.terms.offsetHeight, mapLeast: viewLeast(p) });

/** What the Map, the open parts and the terminals share. @param {Record<string, HTMLElement>} p */
function roomOf(p) {
  const open = isOpen(p);
  const fixed = [p.asks, p.goal, ...(open.tasks ? [] : [p.tasks]), ...(open.activity ? [] : [p.activity])];
  // Borders and the terminals' margin: what's around a part isn't its own.
  const around = [p.card, p.goal, ...(p.terms.hidden ? [] : [p.terms])].reduce((sum, el) => sum + outside(el), 0);
  return p.main.clientHeight - around - fixed.reduce((sum, el) => sum + el.offsetHeight, 0);
}

/**
 * What the view keeps: the Map's least, or more where the stylesheet holds its card higher than that and the goal row
 * (the Line's card).
 * @param {Record<string, HTMLElement>} p
 */
function viewLeast(p) {
  // A height set before is taken off while the stylesheet's is read.
  const set = p.card.style.minHeight;
  p.card.style.minHeight = '';
  const card = parseFloat(p.card.ownerDocument.defaultView?.getComputedStyle(p.card).minHeight ?? '') || 0;
  p.card.style.minHeight = set;
  const goal = p.goal.offsetHeight ? p.goal.offsetHeight + outside(p.goal) : 0;
  return Math.max(TEAM_LEAST.map, card - goal - outside(p.card));
}

/** An element's margins and borders, top and bottom. @param {HTMLElement} el */
function outside(el) {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!style) return 0;
  return [style.marginTop, style.marginBottom, style.borderTopWidth, style.borderBottomWidth].reduce((sum, v) => sum + (parseFloat(v) || 0), 0);
}

/**
 * The heights wanted now: the saved ones, or during a drag those it has come to (also of a part still at its usual
 * height, so that room goes where the rules say).
 * @param {Sizing} sizing
 */
const wanted = ({ drag }) => (drag ? { tasks: drag.after.tasks, activity: drag.after.activity } : savedSizes());

/**
 * @param {HTMLElement} el
 * @param {number | undefined} height
 * @param {number} [least] what it keeps at its usual height; without it, the stylesheet's
 */
function setHeight(el, height, least) {
  el.style.flex = height === undefined ? '' : `0 0 ${height}px`;
  const usual = least === undefined ? '' : `${least}px`;
  el.style.minHeight = height === undefined ? usual : '0';
  el.classList.toggle('sized', height !== undefined);
}

/** Which edges there are: none on a folded part; Tasks' is next to the terminal when one is shown. @param {Record<string, HTMLElement>} p @param {boolean} sizing */
function showEdges(p, sizing) {
  const open = isOpen(p);
  const terminal = !p.terms.hidden;
  p.tasksTop.hidden = !sizing || !open.tasks || terminal;
  p.tasksLow.hidden = !sizing || !open.tasks || !terminal;
  p.activityEdge.hidden = !sizing || !open.activity;
}

/** What shows on the page, beside the room. @param {Record<string, HTMLElement>} p */
const shownParts = p => ({ terminal: !p.terms.hidden, tasksOpen: isOpen(p).tasks, activityOpen: isOpen(p).activity, mapLeast: viewLeast(p) });

/**
 * Holds the asks to what the parts under them leave: they scroll, so everything under them stays in reach.
 * @param {Record<string, HTMLElement>} p
 * @param {boolean} sizing
 */
function fitAsks(p, sizing) {
  // The stylesheet's cap first; a lower one only where that's too much.
  const scrolled = p.asks.scrollTop;
  p.asks.style.maxHeight = '';
  if (!sizing || !p.asks.offsetHeight) return;
  const most = mostAsks(roomOf(p) + p.asks.offsetHeight, shownParts(p));
  if (p.asks.offsetHeight > most) p.asks.style.maxHeight = `${most}px`;
  p.asks.scrollTop = scrolled;
}

/** Puts the heights on the page, fitted to its room. @param {Record<string, HTMLElement>} p */
function apply(p) {
  const sizing = sizingOf(p);
  showEdges(p, sizing.sizing);
  // A page out of view has no room to fit to; its observer says when it has one.
  if (sizing.sizing && !p.main.clientHeight) return;
  fitAsks(p, sizing.sizing);
  const open = isOpen(p);
  const fitted = sizing.sizing ? fittedHeights(wanted(sizing), { room: roomOf(p), ...shownParts(p) }) : {};
  // Squeezed, the parts can be taller than the page together: it scrolls to them.
  p.main.classList.toggle(SHORT_CLASS, fitted.map !== undefined);
  setHeight(p.card, fitted.map === undefined ? undefined : fitted.map + p.goal.offsetHeight);
  // The stylesheet lets parts at their usual height go lower, for a page too short for every least (then fitted has the
  // Map's height too). With room for them, they keep them.
  const fits = sizing.sizing && fitted.map === undefined;
  setHeight(p.tasks, fitted.tasks, fits && open.tasks ? TEAM_LEAST.tasks : undefined);
  setHeight(p.terms, fitted.terminal, fits && !p.terms.hidden ? TEAM_LEAST.terminal : undefined);
  setHeight(p.activity, fitted.activity);
  for (const [edge, part] of edgesOf(p)) {
    if (edge.hidden) continue;
    edge.setAttribute('aria-valuemin', String(TEAM_LEAST[part]));
    edge.setAttribute('aria-valuenow', String(p[part].offsetHeight));
  }
}

/** Each edge, its part, and which way its height grows as the edge moves down. @param {Record<string, HTMLElement>} p @returns {[HTMLElement, SizedPart, number][]} */
const edgesOf = p => [[p.tasksTop, TEAM_PART.tasks, -1], [p.tasksLow, TEAM_PART.tasks, 1], [p.activityEdge, TEAM_PART.activity, -1]];

/** @param {Record<string, HTMLElement>} p */
function resized(p) {
  apply(p);
  scheduleFit();
}

/** @param {Record<string, HTMLElement>} p @param {{ before: PartHeights, after: PartHeights }} drag */
const keep = (p, { before, after }) => keepResize(before, after, isOpen(p).tasks);

/** @param {Record<string, HTMLElement>} p @param {HTMLElement} edge @param {SizedPart} part @param {number} grows */
function wireEdge(p, edge, part, grows) {
  edge.addEventListener('pointerdown', down => {
    if (down.button !== 0) return;
    down.preventDefault();
    edge.focus();
    const sizing = sizingOf(p);
    const before = measure(p);
    dragPointer(edge, down, e => {
      const height = before[part] + grows * (e.clientY - down.clientY);
      sizing.drag = { before, after: resizedHeights(part, height, before, isOpen(p).tasks) };
      resized(p);
    }, () => {
      if (!sizing.drag) return;
      keep(p, sizing.drag);
      sizing.drag = null;
      resized(p);
    });
  });
  edge.addEventListener('keydown', e => {
    const way = KEYS[e.key];
    if (!way) return;
    e.preventDefault();
    const before = measure(p);
    keep(p, { before, after: resizedHeights(part, before[part] + grows * way * STEP_PX, before, isOpen(p).tasks) });
    resized(p);
  });
  edge.addEventListener('dblclick', () => {
    usualSize(part);
    resized(p);
  });
}

/** Wires the page's edges, once for its parts. @param {Record<string, HTMLElement>} p */
export function wireResize(p) {
  for (const [edge, part, grows] of edgesOf(p)) wireEdge(p, edge, part, grows);
}

/**
 * Fits the page after a draw, and from then on whenever its room changes: watched by the window it's in, which is
 * another one once the run goes out into its own.
 * @param {Record<string, HTMLElement>} p
 * @param {boolean} sizing false on a view without these parts (the plan, Planning, the Summary)
 */
export function fitSizes(p, sizing) {
  const page = sizingOf(p);
  page.sizing = sizing;
  const doc = p.main.ownerDocument;
  if (page.watched !== doc) {
    page.observer?.disconnect();
    const Observer = doc.defaultView?.ResizeObserver;
    page.observer = Observer ? new Observer(() => apply(p)) : null;
    page.observer?.observe(p.main);
    page.watched = doc;
  }
  apply(p);
}
