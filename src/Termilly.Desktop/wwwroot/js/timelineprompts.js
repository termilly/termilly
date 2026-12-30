// @ts-check
// The user's prompts of a chat in its time line (js/focustimeline.js), rules only: which news is which prompt of the
// feed, and news for the prompts nothing was noted of, so that all of them are there.

import { NEWS } from './agenticrules.js';
import { MINUTE_MS } from './util.js';

/** @typedef {import('./agenticrules.js').News} News */
/** @typedef {import('./chatprompts.js').OwnPrompt} OwnPrompt */

/** The feed and an agent's file may tell one prompt's time this far apart, and with other words after its first ones. */
const APART_MS = 2 * MINUTE_MS;
const SAME_CHARS = 40;
/** With other words it's the same only at the very time: one of them is cut or says more. */
const AT_ONCE_MS = 2000;

/** @param {string | undefined} text */
const start = text => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, SAME_CHARS);

/**
 * News with every prompt of the chat among them, and which prompt each is, by its place among them.
 * @param {News[]} news
 * @param {{ id: string, profile: string, startedAt?: number | null }} chat the terminal whose prompts they are
 * @param {OwnPrompt[]} prompts oldest first
 * @returns {{ news: News[], places: Map<News, number>, untimed: Set<News> }} untimed: whose time isn't known, only its order
 */
export function withPrompts(news, chat, prompts) {
  /** @type {Map<News, number>} */ const places = new Map();
  /** @type {Set<News>} */ const untimed = new Set();
  /** @type {News[]} */ const added = [];
  const noted = news.filter(one => one.kind === NEWS.prompt && one.tab === chat.id).sort((a, b) => a.at - b.at);
  const first = prompts.find(({ line }) => line.at != null)?.line.at;
  let last = Math.min(Number(first ?? Infinity) - prompts.length - 1, chat.startedAt ?? Infinity);
  if (!Number.isFinite(last)) last = 0;
  /** Which news each prompt is: the one with its words first, then any left at its very time. @type {Map<number, News>} */
  const found = new Map();
  for (const byWords of [true, false]) prompts.forEach(({ line }, place) => {
    if (found.has(place) || (!byWords && line.at == null)) return;
    const words = start(line.text), at = line.at == null ? null : Number(line.at), most = byWords ? APART_MS : AT_ONCE_MS;
    const one = noted.find(news => !places.has(news) && (at === null || Math.abs(news.at - at) <= most) && (!byWords || start(news.text) === words));
    if (!one) return;
    found.set(place, one);
    places.set(one, place);
  });
  prompts.forEach(({ line }, place) => {
    const at = line.at == null ? null : Number(line.at);
    const same = found.get(place);
    /** @type {News} */
    const one = same ?? { kind: NEWS.prompt, at: at ?? last + 1, tab: chat.id, chat: chat.id, profile: chat.profile, text: line.text };
    if (!same) added.push(one);
    if (!same && at === null) untimed.add(one);
    places.set(one, place);
    last = one.at;
  });
  return { news: added.length ? [...news, ...added] : news, places, untimed };
}
