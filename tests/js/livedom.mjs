// A page's nodes that can change, for the tests of modules that patch them: minidom's, with the DOM methods those use.
import { parseHtml } from './minidom.mjs';

/** Every attribute written since it was last emptied, as "name=value" ("-name" when removed). @type {string[]} */
export const writes = [];
/** Every child put in or taken out since it was last emptied. @type {string[]} */
export const moves = [];

/** Takes a node out of where it was, as the DOM does when it's put somewhere else. */
const take = node => node.parent?.removeChild(node);

/** The document of these nodes: enough of one to make a template. */
const ownerDocument = {
  createElement: () => ({ content: null, set innerHTML(html) { this.content = page(html); } }),
};

/** A node of minidom's made into one that can change. */
export function live(node) {
  const out = {
    nodeType: node.nodeType, nodeName: node.nodeName, nodeValue: node.nodeValue, parent: null, childNodes: [], ownerDocument,
    attrs: new Map(Object.entries(node.attrs ?? {})),
    get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); },
    get firstChild() { return this.childNodes[0] ?? null; },
    get nextSibling() { return this.parent?.childNodes[this.parent.childNodes.indexOf(this) + 1] ?? null; },
    getAttribute(name) { return this.attrs.get(name) ?? null; },
    hasAttribute(name) { return this.attrs.has(name); },
    setAttribute(name, value) { this.attrs.set(name, value); writes.push(`${name}=${value}`); },
    removeAttribute(name) { this.attrs.delete(name); writes.push(`-${name}`); },
    appendChild(child) { return this.insertBefore(child, null); },
    insertBefore(child, after) {
      take(child);
      child.parent = this;
      this.childNodes.splice(after ? this.childNodes.indexOf(after) : this.childNodes.length, 0, child);
      moves.push('in');
      return child;
    },
    replaceChild(child, old) {
      take(child);
      child.parent = this;
      this.childNodes[this.childNodes.indexOf(old)] = child;
      old.parent = null;
      return old;
    },
    removeChild(child) {
      this.childNodes.splice(this.childNodes.indexOf(child), 1);
      child.parent = null;
      moves.push('out');
      return child;
    },
  };
  for (const child of node.childNodes) out.appendChild(live(child));
  return out;
}

/** Some HTML's nodes, in an element. @param {string} html */
export const page = html => live({ nodeType: 1, nodeName: '#ROOT', nodeValue: null, childNodes: parseHtml(html) });

/** The markup a node stands for, to compare. */
export const markup = node => node.nodeType === 3 ? node.nodeValue
  : `<${node.nodeName}${node.attributes.map(a => ` ${a.name}="${a.value}"`).join('')}>${node.childNodes.map(markup).join('')}`;
