// @ts-check
// A chat's prompts that went to new agents, as its lines (js/sentprompts.js sends them): each where it was sent, with the
// new agent's icon and name, which leads to its chat, and folded out the prompt, its branch and state. In the new agent's own
// chat, the first line says where it was started from and leads back. Copies of the chat (js/chatcopy.js) stand there the
// same way, and where its work was handed to another agent (js/handover.js), a line says so.

import { state, emit, runningAgent, EVENTS } from './store.js';
import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { focusTab } from './panes.js';
import { agentKind, kindNamed } from './agentkinds.js';
import { clockOf, timeHtml } from './compactlines.js';
import { menuKey } from './compactcard.js';
import { chapterKey } from './compactchapters.js';
import { groupKey } from './compactgroups.js';
import { isStartingOn } from './sentprompts.js';
import { AGENT_STATE, COMPACT_KIND } from './constants.js';
import { HOW, WORDS, isBrief, briefFrom } from './handoverrules.js';
import { SENT, sentState, sentText, placesOf } from './nextpromptrules.js';
import { PIN_TOGGLE, PIN_FIND } from './pinnedpromptrules.js';

/** @typedef {import('./feedparts.js').Part} Part */
/** @typedef {import('./compactlines.js').CompactLine} CompactLine */
/** @typedef {import('./compactcard.js').Menu} Menu */
/** The question on a terminal's screen, and picking one of its choices (js/compact.js). @typedef {{ menuOf: (tab: Tab) => Menu | null, pick: (tab: Tab, key: string, menu: string) => void }} Asks */

/** A sent prompt's card, also one pinned beside the chat (js/pinnedprompts.js), and the button to its agent. */
export const SENT_ID = 'data-sent';
export const OPEN = 'data-sent-open';
const CHOICE = 'data-sent-choice';
const PARENT = 'data-started-from';
const GIVEN = 'data-given';
/** Folds a sent prompt's card out of its line, or back. */
const UNFOLD = 'data-sent-fold';
/** The card's row with its agent. */
export const SENT_HEAD = 'cv-sent-top';

/**
 * The question a card can answer: one pick of a few. One with boxes to tick, or words to type, is answered in its chat.
 * @param {Menu | null} menu
 */
const answerable = menu => (menu && !menu.multi && !menu.form && !menu.blocked && menu.choices.length ? menu : null);

/**
 * How a sent prompt's agent stands, and its question while it asks.
 * @param {SentPrompt} sent
 * @param {Asks} asks
 */
export function standing(sent, asks) {
  const tab = state.tabs.get(sent.id);
  const agentState = tab && runningAgent(tab) ? tab.agent?.state ?? null : null;
  const starting = isStartingOn(sent);
  const may = !!tab && (starting || agentState === AGENT_STATE.needsInput);
  const menu = may ? asks.menuOf(tab) : null;
  const now = sentState({ open: !!tab, starting, failed: !!sent.failed && !tab?.agent?.hadTurn, asks: !!menu, state: agentState, merged: !!sent.merged });
  // A copy nothing was asked in yet has done nothing: no state to say.
  const unasked = !!sent.how && sent.how !== HOW.hand && now === SENT.done && !tab?.agent?.hadTurn;
  return { now: unasked ? null : now, menu: now === SENT.needs ? menu : null };
}

/** The buttons that answer a question; none when its own chat has to. @param {Menu} menu @param {string} attr says which one */
export const choicesHtml = (menu, attr) => (answerable(menu)?.choices ?? []).map(c => `<button class="btn small" ${attr}="${escapeHtml(c.key)}" title="${escapeHtml(c.detail || c.label)}">${escapeHtml(c.label)}</button>`).join('');

/** @param {Menu} menu */
export function questionHtml(menu) {
  return `<div class="cv-sent-ask" data-menu="${escapeHtml(menuKey(menu))}"><div>${escapeHtml(menu.title)}</div>`
    + `${menu.context?.length ? `<pre>${escapeHtml(menu.context.join('\n'))}</pre>` : ''}<div class="cv-sent-choices">${choicesHtml(menu, CHOICE)}</div></div>`;
}

/** Since when its agent works on it. @param {SentPrompt} sent */
export const workingSince = sent => state.tabs.get(sent.id)?.startedFrom?.at ?? sent.at;
/** Whether there is something to open: not once closed before its agent had a conversation. @param {SentPrompt} sent */
export const isReachable = sent => state.tabs.has(sent.id) || !!sent.session;
/** What opens it, once there is work to see and before. */
const SEE_TEXT = 'See the work';
const OPEN_TEXT = 'Open';
/** The words of what opens it. @param {string | null} now */
export const openText = now => (now === SENT.done ? SEE_TEXT : OPEN_TEXT);

/** What a prompt pinned beside the chat (js/pinnedprompts.js) leaves here while that shows. @param {SentPrompt} sent @param {string} side */
const pinnedLineHtml = (sent, side) => `<button class="cv-sent-line" ${PIN_FIND}="${sent.at}" title="Show it on the ${side}">${ICONS.pin}<span>${escapeHtml(sent.name)}</span><small>Pinned on the ${side}</small></button>`;

/** The sent prompts folded out in each chat, by their time. @type {WeakMap<Tab, Set<number>>} */
const unfolded = new WeakMap();
/** What the Terminals beside a chat (js/focussides.js) say of an agent too, and what of it with a spinner. @type {ReadonlySet<string | null>} */
const SAID_BESIDE = new Set([SENT.starting, SENT.working, SENT.done]);
/** @type {ReadonlySet<string | null>} */
const SPINS_BESIDE = new Set([SENT.starting, SENT.working]);

/** Whether the Terminals beside the chat say how this one stands. @param {Tab} tab @param {SentPrompt} sent @param {string | null} now */
function isSaidBeside(tab, sent, now) {
  if (!SAID_BESIDE.has(now) || (SPINS_BESIDE.has(now) && state.settings.interface.showActivity === false)) return false;
  const child = state.tabs.get(sent.id);
  return !!child && child.wsId === tab.wsId && !child.detached;
}

/** @param {SentPrompt} sent @param {boolean} open */
function foldHtml(sent, open) {
  const hint = open ? 'Hide the prompt' : 'Show the prompt';
  return `<button class="cv-sent-fold" ${UNFOLD}="${sent.at}" aria-expanded="${open}" title="${hint}" aria-label="${hint}">${open ? ICONS.chevronDown : ICONS.chevronRight}</button>`;
}

/** Its state in words, and how long it has worked. @param {SentPrompt} sent @param {string | null} now */
function stateHtml(sent, now) {
  const working = now === SENT.working ? ` · <span data-since="${workingSince(sent)}"></span>` : '';
  return `<span class="cv-sent-state">${now ? escapeHtml(sentText(now, sent.merged?.base)) : ''}${working}</span>`;
}

/** A sent prompt folded to a line: its agent's icon and its name, which opens it. @param {Tab} tab @param {SentPrompt} sent @param {string | null} now */
function foldedHtml(tab, sent, now) {
  const name = escapeHtml(sent.name), title = escapeHtml([sent.name, sent.branch, now ? sentText(now, sent.merged?.base) : ''].filter(Boolean).join('\n'));
  const beside = isSaidBeside(tab, sent, now) ? ' beside' : '';
  return `<div class="cv-sent folded ${now ?? ''}${beside}" ${SENT_ID}="${escapeHtml(sent.id)}">${badgeHtml({ icon: agentKind(sent.agent).icon })}`
    + `${isReachable(sent) ? `<button class="link-btn cv-sent-name" ${OPEN} title="${title}">${name}</button>` : `<span class="cv-sent-name" title="${title}">${name}</span>`}${foldHtml(sent, false)}${stateHtml(sent, now)}</div>`;
}

/**
 * @param {Tab} tab
 * @param {SentPrompt} sent
 * @param {Asks} asks
 * @param {import('./compactlines.js').How} how
 */
function sentHtml(tab, sent, asks, how) {
  const { now, menu } = standing(sent, asks);
  // One that needs the user is answered here: it never folds. A pinned one's line is the pin's, its card for where that isn't.
  const needs = now === SENT.needs;
  if (!needs && !sent.pinned && !unfolded.get(tab)?.has(sent.at)) return foldedHtml(tab, sent, now);
  const time = timeHtml({ at: sent.at }, how);
  const side = sent.pinned?.side, pin = side || sent.how ? '' : `<button class="cv-sent-pin" ${PIN_TOGGLE}="${sent.at}" title="Pin beside the chat" aria-label="Pin beside the chat">${ICONS.pin}</button>`;
  return `${side ? pinnedLineHtml(sent, side) : ''}<div class="cv-sent ${now ?? ''}${side ? ' pinned' : ''}" ${SENT_ID}="${escapeHtml(sent.id)}"><div class="cv-sent-prompt">${escapeHtml(sent.prompt)}${time}</div>`
    + `<div class="${SENT_HEAD}">${badgeHtml({ icon: agentKind(sent.agent).icon })}<span class="cv-sent-name">${escapeHtml(sent.name)}</span><span class="cv-sent-branch">${escapeHtml(sent.branch)}</span>`
    + `${stateHtml(sent, now)}${pin}${isReachable(sent) ? `<button class="btn small" ${OPEN}>${openText(now)}</button>` : ''}${needs || side ? '' : foldHtml(sent, true)}</div>`
    + `${menu ? questionHtml(menu) : ''}</div>`;
}

/** The hand-overs whose given text shows, by the key of its line. @type {WeakMap<Tab, Set<string>>} */
const givenShown = new WeakMap();

/**
 * Where a chat came from: started on a prompt, a copy, or handed over.
 * @param {NonNullable<Tab['startedFrom']>} from
 */
function fromHtml(from) {
  const name = state.tabs.has(from.parent) ? `<button class="link-btn" ${PARENT}>${escapeHtml(from.name)}</button>` : escapeHtml(from.name);
  if (!from.how) return `<div class="cv-from">Started from ${name} on ${escapeHtml(from.branch)}, at ${clockOf(from.at)}</div>`;
  return `<div class="cv-from">${from.how === HOW.hand ? WORDS.got : WORDS.from} ${name}, at ${clockOf(from.at)}</div>`;
}

/**
 * Where another agent took over, in place of the long text it was given.
 * @param {Tab} tab
 * @param {CompactLine} line that text
 * @param {Part} drawn
 * @returns {Part}
 */
function handedPart(tab, line, drawn) {
  const agent = briefFrom(line.text);
  const kind = kindNamed(agent);
  const open = !!givenShown.get(tab)?.has(line.key);
  const time = line.at ? `at ${clockOf(line.at)}` : '';
  const show = `<button class="btn small" ${GIVEN}="${escapeHtml(line.key)}" aria-expanded="${open}">${WORDS.show}</button>`;
  const html = `<div class="cv-sent"><div class="cv-sent-top">${kind ? badgeHtml({ icon: agentKind(kind).icon }) : ''}<span class="cv-sent-name">${WORDS.got} ${escapeHtml(agent)}</span><span class="cv-sent-branch">${time}</span>${show}</div></div>`
    + `<div class="cv-given"${open ? '' : ' hidden'}>${drawn.html}</div>`;
  return { ...drawn, html };
}

/**
 * A chat's lines with its sent prompts among them, each where it was sent, and where the chat was started from on top.
 * @param {Tab} tab
 * @param {CompactLine[]} lines
 * @param {Part[]} parts the lines as drawn
 * @param {Asks} asks
 * @param {import('./compactlines.js').How} how
 * @returns {Part[]}
 */
export function withSentPrompts(tab, lines, parts, asks, how) {
  const briefs = new Map(lines.filter(line => line.kind === COMPACT_KIND.prompt && isBrief(line.text)).map(line => [line.key, line]));
  if (briefs.size) {
    parts = parts.map(part => {
      const line = briefs.get(part.key);
      return line ? handedPart(tab, line, part) : part;
    });
  }
  if (!tab.sentPrompts?.length && !tab.startedFrom) return parts;
  const sentPart = (/** @type {SentPrompt} */ sent) => ({ key: `sent:${sent.at}`, html: sentHtml(tab, sent, asks, how) });
  const drawn = new Set(parts.map(part => part.key));
  const { before, end } = placesOf(lines, tab.sentPrompts ?? [], key => [key, chapterKey(key), groupKey(key)].find(part => drawn.has(part)));
  const top = tab.startedFrom ? [{ key: 'started-from', html: fromHtml(tab.startedFrom) }] : [];
  return [...top, ...parts.flatMap(part => [...(before.get(part.key) ?? []).map(sentPart), part]), ...end.map(sentPart)];
}

/**
 * Wires the lines of a chat: Open, a question's choices, and the way back.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {Asks} asks
 */
export function wireSentPrompts(tab, el, asks) {
  el.addEventListener('click', e => {
    const target = targetOf(e);
    if (target.closest(`[${PARENT}]`)) {
      const parent = tab.startedFrom && state.tabs.get(tab.startedFrom.parent);
      if (parent) focusTab(parent);
      return;
    }
    const given = target.closest(`[${GIVEN}]`)?.getAttribute(GIVEN);
    if (given) {
      const shown = givenShown.get(tab) ?? new Set();
      givenShown.set(tab, shown);
      if (!shown.delete(given)) shown.add(given);
      return void emit(EVENTS.sentPrompts, tab);
    }
    const fold = target.closest(`[${UNFOLD}]`)?.getAttribute(UNFOLD);
    if (fold) {
      const open = unfolded.get(tab) ?? new Set();
      unfolded.set(tab, open);
      if (!open.delete(Number(fold))) open.add(Number(fold));
      return void emit(EVENTS.sentPrompts, tab);
    }
    onSentClick(tab, target, asks);
  });
}

/**
 * A click on a sent prompt's card, in the chat or beside it: Open, or one of its question's choices.
 * @param {Tab} tab
 * @param {Element} target
 * @param {Asks} asks
 */
export function onSentClick(tab, target, asks) {
  const sent = tab.sentPrompts?.find(s => s.id === target.closest(`[${SENT_ID}]`)?.getAttribute(SENT_ID));
  if (!sent) return;
  const child = state.tabs.get(sent.id);
  const choice = target.closest(`[${CHOICE}]`)?.getAttribute(CHOICE);
  if (choice && child) asks.pick(child, choice, /** @type {HTMLElement} */ (target.closest('[data-menu]')).dataset.menu ?? '');
  else if (target.closest(`[${OPEN}]`)) openSent(tab, sent, child);
}

/**
 * Goes to a sent prompt's agent; closed, its conversation comes back (js/inboxpanel.js, as a notification's Open chat).
 * @param {Tab} tab
 * @param {SentPrompt} sent
 * @param {Tab | undefined} child
 */
export function openSent(tab, sent, child) {
  if (child) focusTab(child);
  else if (sent.session) emit(EVENTS.openChat, { key: sent.id, tabId: sent.id, wsId: tab.wsId, name: sent.name, profile: tab.profile, chat: { agentSession: sent.session, agentKind: sent.agent, agentFolder: sent.folder ?? null } });
}
