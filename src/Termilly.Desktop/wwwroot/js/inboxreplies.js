// @ts-check
// What the notification center keeps for agents' whole replies between redraws (js/inboxreply.js draws them): which
// rows are open. Its buttons open and fold a reply, copy it, and Open chat (js/inboxchat.js), also from a closed
// terminal's row.

import { REPLY_DATA, OPEN_CHAT_DATA, COPY_REPLY_DATA, wholeReply } from './inboxreply.js';

/** An open reply's text, in its row (js/inboxreply.js). */
const SAID = '[data-key] .inbox-said';

/**
 * How far each open reply is scrolled, to put back once the panel is drawn again (every redraw replaces it).
 * @param {HTMLElement} panel
 * @returns {() => void} puts them back
 */
export function replyScrolls(panel) {
  const keyOf = (/** @type {Element} */ el) => /** @type {HTMLElement | null} */ (el.closest('[data-key]'))?.dataset.key ?? '';
  const at = new Map([...panel.querySelectorAll(SAID)].map(el => [keyOf(el), el.scrollTop]));
  return () => {
    for (const el of panel.querySelectorAll(SAID)) el.scrollTop = at.get(keyOf(el)) ?? 0;
  };
}

/** The buttons it answers, for the panel's click. */
export const REPLY_BUTTONS = `[${REPLY_DATA}], [${OPEN_CHAT_DATA}], [${COPY_REPLY_DATA}]`;

/**
 * @param {{ note: (key: string) => import('./inbox.js').Note | undefined, copy: (text: string) => void,
 *   openChat: (n: import('./inbox.js').Note) => Promise<void>, changed: () => void }} deps
 *   a note by its key, the clipboard, Open chat, and the panel's redraw
 */
export function inboxReplies({ note, copy, openChat, changed }) {
  /** Rows whose whole reply is open. @type {Set<string>} */
  const open = new Set();
  return {
    /** @param {string} key */
    isOpen: key => open.has(key),
    /**
     * Forgets the rows that are gone.
     * @param {Set<string>} keys the rows there are
     */
    keep(keys) {
      for (const key of open) if (!keys.has(key)) open.delete(key);
    },
    /**
     * A click on one of its buttons; true when it was one.
     * @param {HTMLElement} el
     */
    click(el) {
      const toggled = el.getAttribute(REPLY_DATA);
      const chat = el.getAttribute(OPEN_CHAT_DATA);
      const copied = el.getAttribute(COPY_REPLY_DATA);
      if (toggled) {
        if (!open.delete(toggled)) open.add(toggled);
        changed();
      } else if (chat) {
        const n = note(chat);
        if (n) void openChat(n);
      } else if (copied) {
        const n = note(copied);
        if (n) copy(wholeReply(n));
      }
      return Boolean(toggled || chat || copied);
    },
  };
}
