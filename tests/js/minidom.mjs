// Just enough of an HTML parser for tests: markup into nodes shaped as the DOM's (nodeType, nodeName, nodeValue,
// childNodes, getAttribute), for the modules that read HTML back (js/htmlmarkdown.js) to run in Node. It reads what
// markdown.js writes and what a paste brings: tags with attributes, void tags, comments and character references.

const VOID = new Set(['BR', 'HR', 'IMG', 'INPUT', 'META', 'LINK', 'SOURCE', 'COL', 'WBR']);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/** @param {string} s */
const decode = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, ref) => {
  if (ref in NAMED) return NAMED[ref];
  if (/^#x/i.test(ref)) return String.fromCodePoint(parseInt(ref.slice(2), 16));
  if (ref.startsWith('#')) return String.fromCodePoint(Number(ref.slice(1)));
  return whole;
});

/** @param {string} name @param {Record<string, string>} attrs */
function element(name, attrs) {
  return {
    nodeType: 1, nodeName: name.toUpperCase(), nodeValue: null, childNodes: [], attrs,
    getAttribute(key) { return key.toLowerCase() in this.attrs ? this.attrs[key.toLowerCase()] : null; },
  };
}

/** @param {string} text */
const textNode = text => ({ nodeType: 3, nodeName: '#text', nodeValue: decode(text), childNodes: [] });

/** @param {string} source */
function attributes(source) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const m of source.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

/**
 * The nodes in some HTML.
 * @param {string} html
 */
export function parseHtml(html) {
  const root = element('#root', {});
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const token = /<!--[\s\S]*?-->|<\/\s*([\w-]+)\s*>|<([\w-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
  for (const m of html.matchAll(token)) {
    const [whole, closing, opening, attrs] = m;
    if (whole.startsWith('<!--')) continue;
    if (closing) {
      const name = closing.toUpperCase();
      const at = stack.map(n => n.nodeName).lastIndexOf(name);
      if (at > 0) stack.length = at;
    } else if (opening) {
      const el = element(opening, attributes(attrs.replace(/\/$/, '')));
      top().childNodes.push(el);
      if (!VOID.has(el.nodeName) && !attrs.endsWith('/')) stack.push(el);
    } else {
      top().childNodes.push(textNode(whole));
    }
  }
  return root.childNodes;
}

/**
 * The text in some HTML, as the DOM's textContent gives it.
 * @param {string} html
 */
export const textOfHtml = html => decode(html.replace(/<!--[\s\S]*?-->|<[^>]*>/g, ''));
