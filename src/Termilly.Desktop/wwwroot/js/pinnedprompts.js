// @ts-check
// The prompts sent to new agents that are pinned beside their chat in Focus (research/mockups/pinned-prompt-cards): over
// the side's items, each as a small card (1) or live, with the agent's last steps (3), as Settings and their menu say.
// js/focuschat.js places them, js/sentlines.js has what stays of them in the chat, css/pinnedprompts.css the looks.

import { state, persist, emit, runningAgent, EVENTS } from './store.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { agentKind } from './agentkinds.js';
import { SETTING_VALUES, COMPACT_KIND, COMPACT_VERB } from './constants.js';
import { setSetting } from './preferences.js';
import { SEPARATOR } from './popups.js';
import { inOneSentence } from './childsummary.js';
import { plainWordsHtml } from './markdown.js';
import { turnChanges, countsHtml } from './compactchanges.js';
import { PINNED_PROMPTS_PICK } from './settings/appearancepictures.js';
import { SENT, sentText } from './nextpromptrules.js';
import { SENT_ID, OPEN, standing, isReachable, openText, questionHtml, workingSince } from './sentlines.js';
import { CHAT_SIDE } from './focussiderules.js';
import { pinnedAt, pinOrder, stepOrder } from './pinnedpromptrules.js';

/** @typedef {import('./focussiderules.js').Side} Side */
/** @typedef {import('./sentlines.js').Asks} Asks */
/** @typedef {import('./popups.js').MenuEntry} MenuEntry */

const LOOK = SETTING_VALUES.pinnedPrompts;
/** A pinned prompt, by its time, which it's known by in its chat (its terminal changes when it's reopened). */
export const PIN = 'data-pin';
/** Its buttons: shows all of the prompt, goes to the other side, and is unpinned. */
export const PIN_MORE = 'data-pin-more';
export const PIN_FLIP = 'data-pin-flip';
export const PIN_OFF = 'data-pin-off';
/** Live shows this many of the last steps. */
const STEPS = 3;
/** The steps on one file: its name says enough. @type {ReadonlySet<string | null | undefined>} */
const ON_A_FILE = new Set([COMPACT_VERB.read, COMPACT_VERB.edit, COMPACT_VERB.write]);

const UNPIN_LABEL = 'Unpin';
/** Its state's place has no room for the branch it was merged into. */
const MERGED_TEXT = 'Merged';

/** Where the chat's pin puts one: the side used last. @type {Side} */
let lastSide = CHAT_SIDE.right;

const otherSide = (/** @type {Side} */ side) => (side === CHAT_SIDE.left ? CHAT_SIDE.right : CHAT_SIDE.left);
/** The key by which one is kept open (js/focuschat.js Beside.open). @param {SentPrompt} sent */
export const openKey = sent => `pin:${sent.at}`;

// ---- Where they are ----

/** @param {Tab} chat */
function changed(chat) {
  persist();
  emit(EVENTS.sentPrompts, chat);
}

/** Keeps an order of a side. @param {Tab} chat @param {SentPrompt[]} order @param {Side} side */
function keepOrder(chat, order, side) {
  order.forEach((sent, place) => { sent.pinned = { side, place }; });
  changed(chat);
}

/** Pins one at a side, before another there or last. @param {Tab} chat @param {SentPrompt} sent @param {Side} side @param {SentPrompt | null} [before] */
export function pinAt(chat, sent, side, before = null) {
  lastSide = side;
  keepOrder(chat, pinOrder(chat.sentPrompts ?? [], sent, side, before), side);
}

/** @param {Tab} chat @param {SentPrompt} sent */
export function unpin(chat, sent) {
  delete sent.pinned;
  changed(chat);
}

/** The pin on its card in the chat. @param {Tab} chat @param {SentPrompt} sent */
export const pinFromChat = (chat, sent) => (sent.pinned ? unpin(chat, sent) : pinAt(chat, sent, lastSide));
/** @param {Tab} chat @param {SentPrompt} sent */
export const flip = (chat, sent) => { if (sent.pinned) pinAt(chat, sent, otherSide(sent.pinned.side)); };

// ---- What one says ----

/** The chat that has this terminal's agent live beside it, if one does. @param {Tab | undefined} tab */
export function liveBeside(tab) {
  const chat = state.tabs.get(tab?.startedFrom?.parent ?? '');
  return state.settings.interface.pinnedPrompts === LOOK.live && chat?.sentPrompts?.some(s => s.id === tab?.id && s.pinned) ? chat : null;
}

/** What the agent did since its last prompt. @param {Tab} tab */
function turnOf(tab) {
  const lines = tab.compact?.lines ?? [];
  return lines.slice(lines.findLastIndex(line => line.kind === COMPACT_KIND.prompt) + 1);
}

/** A step in a few words, '' for what isn't one. @param {import('./compactsteps.js').CompactLine} line */
function stepText(line) {
  if (line.kind === COMPACT_KIND.reply) return inOneSentence(line.text);
  if (line.kind !== COMPACT_KIND.tool) return '';
  return `${line.verb ?? ''} ${ON_A_FILE.has(line.verb) ? line.text.split(/[\\/]/).pop() : line.text}`.trim();
}

/**
 * The agent's last steps, oldest first; without its chat (it shows its terminal), what it does now.
 * @param {Tab} tab
 * @returns {{ text: string, full: string }[]}
 */
export function stepsOf(tab) {
  /** @type {{ text: string, full: string }[]} */
  const steps = [];
  const turn = turnOf(tab);
  for (let i = turn.length - 1; i >= 0 && steps.length < STEPS; i--) {
    const text = stepText(turn[i]);
    if (text) steps.unshift({ text, full: turn[i].text });
  }
  const now = tab.agent?.line;
  return steps.length || !now ? steps : [{ text: now, full: now }];
}

/** What live shows: the last steps while it works, then what it said and changed. @param {Tab | undefined} tab @param {string | null} now */
function liveHtml(tab, now) {
  if (!tab || !runningAgent(tab)) return '';
  if (now === SENT.working || now === SENT.needs) {
    const steps = stepsOf(tab);
    return steps.length ? `<div class="pin-steps">${steps.map(({ text, full }, i) => `<span${now === SENT.working && i === steps.length - 1 ? ' class="now"' : ''} title="${escapeHtml(full)}">${escapeHtml(text)}</span>`).join('')}</div>` : '';
  }
  if (now !== SENT.done && now !== SENT.merged) return '';
  const said = inOneSentence(tab.agent?.reply ?? tab.agent?.message ?? ''), counts = countsHtml(turnChanges(turnOf(tab)));
  return `${said ? `<p class="pin-said">${plainWordsHtml(said)}</p>` : ''}${counts ? `<p class="pin-counts">${counts}</p>` : ''}`;
}

/** Whose it is and how it stands; its name goes there. @param {SentPrompt} sent @param {string | null} now */
function footHtml(sent, now) {
  const says = now ? sentText(now, sent.merged?.base) : '';
  const words = now === SENT.working ? `<span data-since="${workingSince(sent)}"></span>` : escapeHtml(now === SENT.merged ? MERGED_TEXT : says);
  const name = escapeHtml(sent.name), title = escapeHtml([sent.name, sent.branch, says].filter(Boolean).join('\n'));
  return `<div class="pin-foot">${badgeHtml({ icon: agentKind(sent.agent).icon })}${isReachable(sent) ? `<button class="pin-name" ${OPEN} title="${title}">${name}</button>` : `<span class="pin-name" title="${title}">${name}</span>`}<span class="pin-state">${words}</span></div>`;
}

/** @param {SentPrompt} sent @param {Side} side */
const toolsHtml = (sent, side) => `<span class="pin-tools"><button ${PIN_FLIP} title="Move to the ${otherSide(side)}" aria-label="Move to the ${otherSide(side)}">${side === CHAT_SIDE.left ? ICONS.chevronRight : ICONS.chevronLeft}</button>`
  + `<button ${PIN_OFF} title="${UNPIN_LABEL}" aria-label="${UNPIN_LABEL}">${ICONS.cross}</button></span>`;

/** @param {SentPrompt} sent @param {boolean} all */
const promptHtml = (sent, all) => `<button class="pin-prompt${all ? ' all' : ''}" ${PIN_MORE} aria-expanded="${all}" title="${all ? 'Show less' : 'Show the whole prompt'}">${escapeHtml(sent.prompt)}</button>`;

/**
 * The prompts pinned at a side of a chat; '' for none.
 * @param {Tab} chat
 * @param {Side} side
 * @param {ReadonlySet<string>} open
 * @param {Asks} asks
 */
export function pinsHtml(chat, side, open, asks) {
  const pins = pinnedAt(chat.sentPrompts ?? [], side), live = state.settings.interface.pinnedPrompts === LOOK.live;
  if (!pins.length) return '';
  return `<div class="pins">${pins.map(sent => {
    const { now, menu } = standing(sent, asks), foot = footHtml(sent, now);
    const body = live ? foot + (menu ? '' : liveHtml(state.tabs.get(sent.id), now)) : promptHtml(sent, open.has(openKey(sent))) + foot;
    return `<article class="pin ${now ?? ''}" ${PIN}="${sent.at}" ${SENT_ID}="${escapeHtml(sent.id)}" draggable="true" aria-label="${escapeHtml(sent.name)}">${body}${menu ? questionHtml(menu) : ''}${toolsHtml(sent, side)}</article>`;
  }).join('')}</div>`;
}

// ---- Its menu ----

/**
 * The menu of a pinned prompt: how all of them show, its agent and its place in the chat, where it goes, Unpin.
 * @param {Tab} chat
 * @param {SentPrompt} sent
 * @param {{ open: () => void, show: () => void }} goes
 * @returns {MenuEntry[]}
 */
export function pinEntries(chat, sent, { open, show }) {
  const side = sent.pinned?.side ?? lastSide;
  const step = (/** @type {string} */ label, /** @type {string} */ icon, /** @type {boolean} */ up) => {
    const order = stepOrder(chat.sentPrompts ?? [], sent, up);
    return { label, icon, disabled: !order, action: () => { if (order) keepOrder(chat, order, side); } };
  };
  return [
    ...PINNED_PROMPTS_PICK.options.map(([value, label]) => ({ label, picked: state.settings.interface.pinnedPrompts === value, action: () => setSetting(PINNED_PROMPTS_PICK.key, value) })),
    SEPARATOR,
    { label: openText(standing(sent, NO_ASKS).now), icon: ICONS.launch, disabled: !isReachable(sent), action: open },
    { label: 'Show in the chat', icon: ICONS.prompts, action: show },
    SEPARATOR,
    step('Move up', ICONS.chevronUp, true), step('Move down', ICONS.chevronDown, false),
    { label: `Move to the ${otherSide(side)}`, icon: side === CHAT_SIDE.left ? ICONS.chevronRight : ICONS.chevronLeft, action: () => flip(chat, sent) },
    SEPARATOR,
    { label: UNPIN_LABEL, icon: ICONS.pin, action: () => unpin(chat, sent) },
  ];
}
/** The menu says nothing of a question. @type {Asks} */
const NO_ASKS = Object.freeze({ menuOf: () => null, pick: () => {} });
