// @ts-check
// What the notification center keeps for agents' whole replies between redraws (js/inboxreply.js draws them): which
// rows are open, and which closed terminal's row asks to restore it. Its buttons open and fold a reply, copy it, and
// Open chat (js/inboxchat.js), also from a closed terminal's row: with Restore closed sessions on click off, that
// asks Restore session? under the row first.

import { REPLY_DATA, OPEN_CHAT_DATA, COPY_REPLY_DATA, RESTORE_DATA, RESTORE_CANCEL_DATA, wholeReply } from './inboxreply.js';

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
export const REPLY_BUTTONS = `[${REPLY_DATA}], [${OPEN_CHAT_DATA}], [${COPY_REPLY_DATA}], [${RESTORE_DATA}], [${RESTORE_CANCEL_DATA}]`;

/** @typedef {import('./inbox.js').Note} Note */

/**
 * The question a closed terminal's row asks before its session comes back: one row at a time.
 * @param {{ note: (key: string) => Note | undefined, openChat: (n: Note) => Promise<void>, changed: () => void,
 *   askFirst: (n: Note) => boolean }} deps
 */
function restoreQuestion({ note, openChat, changed, askFirst }) {
  /** @type {string | null} */
  let asking = null;
  /** @param {string | null} key */
  const ask = key => {
    asking = key;
    changed();
  };
  return {
    /** @param {string} key */
    isAsking: key => asking === key,
    /** Open chat: asks first, or goes there. @param {string} key */
    chatOrAsk(key) {
      const n = note(key);
      if (n && askFirst(n)) return ask(key);
      // Going to an open terminal answers any question left on another row.
      if (asking !== null) ask(null);
      if (n) void openChat(n);
    },
    /** Restore: the question goes and the session comes back. @param {string} key */
    restore(key) {
      const n = note(key);
      ask(null);
      if (n) void openChat(n);
    },
    /** Cancel, Esc or a click elsewhere: false when nothing was asked. */
    stop() {
      if (asking === null) return false;
      ask(null);
      return true;
    },
    /** @param {Set<string>} keys the rows there are */
    keep(keys) {
      if (asking !== null && !keys.has(asking)) asking = null;
    },
  };
}

/**
 * @param {{ note: (key: string) => Note | undefined, copy: (text: string) => void, openChat: (n: Note) => Promise<void>,
 *   changed: () => void, askFirst: (n: Note) => boolean }} deps
 *   a note by its key, the clipboard, Open chat, the panel's redraw, and whether Open chat asks first (the setting is
 *   off and the terminal closed)
 */
export function inboxReplies({ note, copy, openChat, changed, askFirst }) {
  /** Rows whose whole reply is open. @type {Set<string>} */
  const open = new Set();
  const question = restoreQuestion({ note, openChat, changed, askFirst });
  /** @param {string} key */
  const copyReply = key => {
    const n = note(key);
    if (n) copy(wholeReply(n));
  };
  return {
    /** @param {string} key */
    isOpen: key => open.has(key),
    isAsking: question.isAsking,
    /** Folds the question (Esc, a click elsewhere); false when none was asked. */
    stopAsking: question.stop,
    /**
     * Forgets the rows that are gone.
     * @param {Set<string>} keys the rows there are
     */
    keep(keys) {
      for (const key of open) if (!keys.has(key)) open.delete(key);
      question.keep(keys);
    },
    /**
     * A click on one of its buttons; true when it was one.
     * @param {HTMLElement} el
     */
    click(el) {
      const toggled = el.getAttribute(REPLY_DATA);
      const chat = el.getAttribute(OPEN_CHAT_DATA);
      const copied = el.getAttribute(COPY_REPLY_DATA);
      const restored = el.getAttribute(RESTORE_DATA);
      const cancelled = el.getAttribute(RESTORE_CANCEL_DATA);
      if (toggled) {
        if (!open.delete(toggled)) open.add(toggled);
        changed();
      } else if (chat) question.chatOrAsk(chat);
      else if (copied) copyReply(copied);
      else if (restored) question.restore(restored);
      else if (cancelled) question.stop();
      return Boolean(toggled || chat || copied || restored || cancelled);
    },
  };
}
