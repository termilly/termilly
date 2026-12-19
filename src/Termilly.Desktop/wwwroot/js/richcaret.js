// @ts-check
// Places in the Notepad's Rich view (js/notepadrich.js) counted in characters of text, as js/richtext.js counts them in
// a block's drawn HTML: how far into some nodes a point is, the point that far in, and showing it.

/**
 * How many characters of text come before a point, from the start of `first`.
 * @param {Node} first
 * @param {Node} node @param {number} offset the point
 */
export function textBefore(first, node, offset) {
  const range = first.ownerDocument?.createRange();
  if (!range) return 0;
  range.setStartBefore(first);
  range.setEnd(node, offset);
  return textCount(range.cloneContents());
}

const BR = 'BR';

/** Characters of text in some nodes, a line break counted as one (js/richtext.js counts them so). @param {Node} root */
function textCount(root) {
  const walker = /** @type {Document} */ (root.ownerDocument).createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let count = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    count += node.nodeType === Node.TEXT_NODE ? node.nodeValue?.length ?? 0 : Number(node.nodeName === BR);
  }
  return count;
}

/**
 * The point `count` characters of text into `root`. Where that's the end of one text and the start of the next (the
 * end of a line, the start of the next), `atEnd` picks the first.
 * @param {Node} root @param {number} count @param {boolean} atEnd
 * @returns {{ node: Node, offset: number }}
 */
export function pointAt(root, count, atEnd) {
  const doc = /** @type {Document} */ (root.ownerDocument);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let left = count;
  /** @type {Node | null} */
  let last = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType !== Node.TEXT_NODE) {
      // A line break is one character: the place before it, or past it.
      if (node.nodeName !== BR || !node.parentNode) continue;
      if (left === 0) return { node: node.parentNode, offset: [...node.parentNode.childNodes].indexOf(/** @type {ChildNode} */ (node)) };
      left--;
      continue;
    }
    const length = node.nodeValue?.length ?? 0;
    if (left < length || (left === length && atEnd)) return { node, offset: left };
    left -= length;
    last = node;
  }
  return last ? { node: last, offset: last.nodeValue?.length ?? 0 } : { node: root, offset: 0 };
}

/**
 * A range scrolled into sight within `box` when it's out of it (the selection isn't touched, so the focus stays where
 * it is).
 * @param {HTMLElement} box @param {Range} range
 */
export function showRange(box, range) {
  const rects = range.getClientRects();
  const node = range.startContainer;
  const at = rects[0] ?? (node instanceof Element ? node : node.parentElement)?.getBoundingClientRect();
  if (!at) return;
  const view = box.getBoundingClientRect();
  if (at.top < view.top || at.bottom > view.bottom) box.scrollTop += at.top - view.top - box.clientHeight / 2;
}
