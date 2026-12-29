// @ts-check
// Done cards put away in a chat while its agent answers a prompt the user sent with them in sight: the ones of the
// terminals it started (js/worktreeasks.js chatsOf). They come back once that turn ends. A terminal's own card is away
// whenever its agent works (js/worktreedone.js).

/** The turns each chat's agent had begun when last seen: one more is a prompt; an agent going on by itself begins none. @type {WeakMap<Tab, number>} */
const turnsSeen = new WeakMap();
/** The terminals whose cards are away, by the chat they are away from. @type {WeakMap<Tab, Set<Tab>>} */
const away = new WeakMap();

/** @param {Tab} chat @param {Tab} tab whose card it is */
export const isPutAway = (chat, tab) => !!away.get(chat)?.has(tab);

/**
 * A chat's agent works: when a prompt began that, the cards in sight go.
 * @param {Tab} chat
 * @param {() => Tab[]} inSight the terminals whose cards the chat shows
 * @returns {Tab[]} those whose card went
 */
export function putAwayOnPrompt(chat, inSight) {
  const turns = chat.agentTurns ?? 0;
  const prompted = turns > (turnsSeen.get(chat) ?? 0);
  turnsSeen.set(chat, turns);
  if (!prompted) return [];
  const gone = inSight().filter(tab => !isPutAway(chat, tab));
  away.set(chat, new Set([...(away.get(chat) ?? []), ...gone]));
  return gone;
}

/**
 * The chat's turn ended: its cards are back.
 * @param {Tab} chat
 * @returns {Tab[]} the terminals whose cards are
 */
export function bringBack(chat) {
  const back = [...(away.get(chat) ?? [])];
  away.delete(chat);
  return back;
}
