// @ts-check
// Draws a list again by changing only what differs, not by replacing all its markup. A row that stays the same element
// keeps its hover (a replaced one loses it, its background fading out and back in: a blink under the pointer) and the
// spinners in it keep turning instead of starting over.

/** The attributes that say which thing an element stands for: a different value there means a different row. */
const IDENTITY = ['data-ws', 'data-tab', 'data-menu', 'data-own-item'];
/** Node.ELEMENT_NODE, named here so the module also runs where there's no DOM (its tests). */
const ELEMENT_NODE = 1;
/** Boxes the user types in: what's typed is their value, not an attribute, so one is kept only when nothing about it changed. */
const TYPED_IN = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Whether `now` can be patched into `before`: the same kind of node, and for an element the same tag and thing.
 * @param {Node} before
 * @param {Node} now
 */
function sameThing(before, now) {
  if (before.nodeType !== now.nodeType || before.nodeName !== now.nodeName) return false;
  if (before.nodeType !== ELEMENT_NODE) return true;
  const a = /** @type {Element} */ (before);
  const b = /** @type {Element} */ (now);
  if (TYPED_IN.has(a.nodeName)) return a.attributes.length === b.attributes.length && [...b.attributes].every(({ name, value }) => a.getAttribute(name) === value);
  return IDENTITY.every(name => a.getAttribute(name) === b.getAttribute(name));
}

/**
 * Gives `el` the attributes of `now`, touching only those that differ.
 * @param {Element} el
 * @param {Element} now
 */
function patchAttributes(el, now) {
  for (const { name } of [...el.attributes]) {
    if (!now.hasAttribute(name)) el.removeAttribute(name);
  }
  for (const { name, value } of [...now.attributes]) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
}

/**
 * Makes `before` look as `now` does, keeping it.
 * @param {Node} before
 * @param {Node} now
 */
function patchNode(before, now) {
  if (before.nodeType === ELEMENT_NODE) {
    patchAttributes(/** @type {Element} */ (before), /** @type {Element} */ (now));
    patchChildren(before, now);
  } else if (before.nodeValue !== now.nodeValue) {
    before.nodeValue = now.nodeValue;
  }
}

/**
 * Makes the children of `target` those of `source`: a child that's the same thing is kept and patched, the rest are
 * moved over from `source` (which loses them) or removed.
 * @param {Node} target
 * @param {Node} source
 */
export function patchChildren(target, source) {
  patchNodes(target, [...target.childNodes], [...source.childNodes]);
}

/**
 * The same for some of an element's children, next to each other.
 * @param {Node} target
 * @param {Node[]} have those children
 * @param {Node[]} want what they should be
 * @param {Node | null} [after] the child after them; none when they're the last
 * @returns {Node[]} what they are now
 */
export function patchNodes(target, have, want, after = null) {
  const shown = want.map((now, i) => {
    const before = have[i];
    if (before && sameThing(before, now)) {
      patchNode(before, now);
      return before;
    }
    if (before) target.replaceChild(now, before);
    else if (after) target.insertBefore(now, after);
    else target.appendChild(now);
    return now;
  });
  for (const extra of have.slice(want.length)) target.removeChild(extra);
  return shown;
}

/**
 * Some HTML's nodes, apart from the page: nothing in it runs or loads.
 * @param {Document} doc the document they're for (a detached window has its own)
 * @param {string} html
 */
export function fragmentOf(doc, html) {
  const template = doc.createElement('template');
  template.innerHTML = html;
  return template.content;
}

/**
 * Sets an element's markup by patching what's there (see the top of this file). Nothing changes when it's the same.
 * @param {HTMLElement} el
 * @param {string} html
 */
export const patchHtml = (el, html) => patchChildren(el, fragmentOf(el.ownerDocument, html));
