// @ts-check
// kitty's notification sequence (OSC 99: `key=value:…;payload`). Only a notification's title or body is news; the
// rest of the protocol (asking what the terminal can show, closing one, icons, buttons) alerts nobody. OpenCode asks
// at every start, and that question read as a notification rang "needs you" each time Termilly opened.

/** What a sequence is: a question about what the terminal shows, or a notification's text. */
export const NOTICE = Object.freeze({ query: 'query', text: 'text' });

/** The payload kinds of the protocol that matter here: a question, and the two that carry text. */
const PAYLOAD = Object.freeze({ query: '?', title: 'title', body: 'body' });
/** d=0: more parts of the same notification follow. */
const MORE_TO_COME = '0';
/** e=1: the payload is base64. */
const BASE64 = '1';
/** Parts without an id belong to one notification. */
const NO_ID = '';
/** The most one notification holds (as sent, base64 or not), and how many unfinished ones are kept: a program can't fill memory. */
const MAX_TEXT = 4096;
const MAX_OPEN = 8;
/** The characters an id may have (kitty's spec); another id isn't echoed back. */
const SAFE_ID = /^[\w+.-]+$/;
const OSC_START = '\x1b]99;';
const OSC_END = '\x1b\\';
/** What Termilly shows: a title and a body, whenever they come (it doesn't hold them back by focus). */
const SHOWS = `p=${PAYLOAD.title},${PAYLOAD.body}:o=always`;

/** @typedef {{ kind: 'query', id: string | null } | { kind: 'text', text: string }} KittyNotice */
/** A title or body as sent so far; base64 is decoded only at the end, as a part may end anywhere in it. @typedef {{ sent: string, base64: boolean }} Part */
/** @typedef {{ title: Part, body: Part }} Parts */

/**
 * The metadata keys of a sequence, by name.
 * @param {string} meta
 */
function keysOf(meta) {
  /** @type {Map<string, string>} */
  const keys = new Map();
  for (const pair of meta.split(':')) {
    const at = pair.indexOf('=');
    if (at > 0) keys.set(pair.slice(0, at), pair.slice(at + 1));
  }
  return keys;
}

/** Base64 up to and with its padding: where a part encoded on its own ends. */
const PADDED_GROUPS = /[^=]+=*|=+/g;

/**
 * The text of base64 sent in parts, split anywhere or each encoded on its own (both are the spec's); '' when it isn't base64.
 * @param {string} sent
 */
function decoded(sent) {
  try {
    const bytes = (sent.match(PADDED_GROUPS) ?? []).flatMap(group => Array.from(atob(group), c => c.charCodeAt(0)));
    return new TextDecoder().decode(Uint8Array.from(bytes));
  } catch (e) {
    if (e instanceof DOMException) return ''; // atob: not base64
    throw e;
  }
}

/** @param {Part} part */
const textOf = part => (part.base64 ? decoded(part.sent) : part.sent);

/**
 * The parts of a notification put together, or null when they hold no text.
 * @param {Parts} parts
 * @returns {KittyNotice | null}
 */
function told({ title, body }) {
  const text = [title, body].map(textOf).filter(s => s.trim()).join(': ');
  return text ? { kind: NOTICE.text, text } : null;
}

/**
 * A terminal's reader of OSC 99 sequences: each gives a question to answer, a notification's text once its last part
 * is in, or null for nothing to tell the user. Each terminal has its own, as parts of one notification may be apart.
 */
export function kittyReader() {
  /** Notifications still coming in, by id, oldest first. @type {Map<string, Parts>} */
  const open = new Map();
  /** @param {string} id */
  const partsOf = id => {
    const parts = open.get(id) ?? { title: { sent: '', base64: false }, body: { sent: '', base64: false } };
    open.delete(id);
    open.set(id, parts);
    if (open.size > MAX_OPEN) open.delete(/** @type {string} */ (open.keys().next().value));
    return parts;
  };
  return (/** @type {string} */ data) => {
    const split = data.indexOf(';');
    const keys = keysOf(split < 0 ? '' : data.slice(0, split));
    const payload = split < 0 ? data : data.slice(split + 1);
    const kind = keys.get('p') ?? PAYLOAD.title;
    const id = keys.get('i') ?? NO_ID;
    if (kind === PAYLOAD.query) return { kind: NOTICE.query, id: keys.get('i') ?? null };
    const parts = partsOf(id);
    if (payload && (kind === PAYLOAD.title || kind === PAYLOAD.body)) {
      const part = kind === PAYLOAD.title ? parts.title : parts.body;
      part.sent = (part.sent + payload).slice(0, MAX_TEXT);
      part.base64 = keys.get('e') === BASE64;
    }
    if (keys.get('d') === MORE_TO_COME) return null;
    open.delete(id);
    return told(parts);
  };
}

/**
 * The answer to a program asking what Termilly shows.
 * @param {string | null} id the question's id, echoed so the program knows the answer is to it
 */
export function kittyQueryReply(id) {
  const ownId = id && SAFE_ID.test(id) ? `i=${id}:` : '';
  return `${OSC_START}${ownId}p=${PAYLOAD.query};${SHOWS}${OSC_END}`;
}
