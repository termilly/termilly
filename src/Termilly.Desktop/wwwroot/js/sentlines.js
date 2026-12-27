// @ts-check
// A chat's prompts that went to new agents, as its lines (js/sentprompts.js sends them): each where it was sent, with the
// new agent's name, branch and state, its question while it asks one, and a button to its chat. In the new agent's own
// chat, the first line says where it was started from and leads back. Copies of the chat, and its work handed to another
// agent (js/chatcopy.js, js/handover.js), stand there the same way.

import { state, emit, runningAgent, EVENTS } from './store.js';
import { escapeHtml, badgeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { focusTab } from './panes.js';
import { agentKind } from './agentkinds.js';
import { clockOf, timeHtml } from './compactlines.js';
import { menuKey } from './compactcard.js';
import { chapterKey } from './compactchapters.js';
import { groupKey } from './compactgroups.js';
import { isStartingOn } from './sentprompts.js';
import { agentSessionOf } from './agentsession.js';
import { AGENT_STATE, COMPACT_KIND } from './constants.js';
import { HOW, WORDS, staysOpen, isBrief } from './handoverrules.js';
import { SENT, sentState, sentText, placesOf } from './nextpromptrules.js';

/** @typedef {import('./feedparts.js').Part} Part */
/** @typedef {import('./compactlines.js').CompactLine} CompactLine */
/** @typedef {import('./compactcard.js').Menu} Menu */
/** The question on a terminal's screen, and picking one of its choices (js/compact.js). @typedef {{ menuOf: (tab: Tab) => Menu | null, pick: (tab: Tab, key: string, menu: string) => void }} Asks */

const SENT_ID = 'data-sent';
const OPEN = 'data-sent-open';
const CHOICE = 'data-sent-choice';
const PARENT = 'data-started-from';
const GIVEN = 'data-given';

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
function standing(sent, asks) {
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

/**
 * @param {SentPrompt} sent
 * @param {Menu} menu
 */
function questionHtml(sent, menu) {
  const buttons = answerable(menu)?.choices.map(c => `<button class="btn small" ${CHOICE}="${escapeHtml(c.key)}" title="${escapeHtml(c.detail || c.label)}">${escapeHtml(c.label)}</button>`) ?? [];
  return `<div class="cv-sent-ask" data-menu="${escapeHtml(menuKey(menu))}"><div>${escapeHtml(menu.title)}</div>`
    + `${menu.context?.length ? `<pre>${escapeHtml(menu.context.join('\n'))}</pre>` : ''}<div class="cv-sent-choices">${buttons.join('')}</div></div>`;
}

/**
 * @param {SentPrompt} sent
 * @param {string} here the agent of the chat it's in
 * @param {Asks} asks
 * @param {import('./compactlines.js').How} how
 */
function sentHtml(sent, here, asks, how) {
  const { now, menu } = standing(sent, asks);
  const working = now === SENT.working ? ` · <span data-since="${state.tabs.get(sent.id)?.startedFrom?.at ?? sent.at}"></span>` : '';
  // Closed before its agent had a conversation: there is nothing to open.
  const reachable = state.tabs.has(sent.id) || !!sent.session;
  const time = timeHtml({ at: sent.at }, how);
  const stays = sent.how === HOW.hand ? `<div class="cv-stays">${escapeHtml(staysOpen(here))}</div>` : '';
  return `<div class="cv-sent ${now ?? ''}" ${SENT_ID}="${escapeHtml(sent.id)}"><div class="cv-sent-prompt">${escapeHtml(sent.prompt)}${time}</div>`
    + `<div class="cv-sent-top">${badgeHtml({ icon: agentKind(sent.agent).icon })}<span class="cv-sent-name">${escapeHtml(sent.name)}</span><span class="cv-sent-branch">${escapeHtml(sent.branch)}</span>`
    + `<span class="cv-sent-state">${now ? escapeHtml(sentText(now, sent.merged?.base)) : ''}${working}</span>${reachable ? `<button class="btn small" ${OPEN}>${now === SENT.done ? 'See the work' : 'Open'}</button>` : ''}</div>`
    + `${menu ? questionHtml(sent, menu) : ''}</div>${stays}`;
}

/** The chats that show what they were given when their work was handed over. @type {WeakSet<Tab>} */
const givenShown = new WeakSet();

/**
 * Where a chat came from: started on a prompt, a copy, or handed over, with what it was given in place of that long prompt.
 * @param {Tab} tab
 * @param {NonNullable<Tab['startedFrom']>} from
 * @param {Part | undefined} brief that prompt as drawn, once the chat has it
 */
function fromHtml(tab, from, brief) {
  const name = state.tabs.has(from.parent) ? `<button class="link-btn" ${PARENT}>${escapeHtml(from.name)}</button>` : escapeHtml(from.name);
  if (!from.how) return `<div class="cv-from">Started from ${name} on ${escapeHtml(from.branch)}, at ${clockOf(from.at)}</div>`;
  if (from.how !== HOW.hand) return `<div class="cv-from">${WORDS.from} ${name}, at ${clockOf(from.at)}</div>`;
  const open = givenShown.has(tab);
  const show = brief ? `<button class="btn small" ${GIVEN} aria-expanded="${open}">${WORDS.show}</button>` : '';
  return `<div class="cv-sent"><div class="cv-sent-top">${badgeHtml({ icon: agentKind(from.talk?.agent).icon })}<span class="cv-sent-name">${WORDS.got} ${name}</span><span class="cv-sent-branch">at ${clockOf(from.at)}</span>${show}</div></div>`
    + (brief ? `<div class="cv-given"${open ? '' : ' hidden'}>${brief.html}</div>` : '');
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
  if (!tab.sentPrompts?.length && !tab.startedFrom) return parts;
  const here = agentKind(runningAgent(tab) ?? agentSessionOf(tab)?.agentKind).short;
  const sentPart = (/** @type {SentPrompt} */ sent) => ({ key: `sent:${sent.at}`, html: sentHtml(sent, here, asks, how) });
  const given = tab.startedFrom?.how === HOW.hand ? lines.find(line => line.kind === COMPACT_KIND.prompt && isBrief(line.text))?.key : undefined;
  const brief = parts.find(part => part.key === given);
  parts = brief ? parts.filter(part => part !== brief) : parts;
  const drawn = new Set(parts.map(part => part.key));
  const { before, end } = placesOf(lines, tab.sentPrompts ?? [], key => [key, chapterKey(key), groupKey(key)].find(part => drawn.has(part)));
  const top = tab.startedFrom ? [{ key: 'started-from', html: fromHtml(tab, tab.startedFrom, brief) }] : [];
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
    if (target.closest(`[${GIVEN}]`)) {
      if (!givenShown.delete(tab)) givenShown.add(tab);
      return void emit(EVENTS.sentPrompts, tab);
    }
    const sent = tab.sentPrompts?.find(s => s.id === target.closest(`[${SENT_ID}]`)?.getAttribute(SENT_ID));
    if (!sent) return;
    const child = state.tabs.get(sent.id);
    const choice = target.closest(`[${CHOICE}]`)?.getAttribute(CHOICE);
    if (choice && child) asks.pick(child, choice, /** @type {HTMLElement} */ (target.closest('[data-menu]')).dataset.menu ?? '');
    else if (target.closest(`[${OPEN}]`)) open(tab, sent, child);
  });
}

/**
 * Goes to a sent prompt's agent; closed, its conversation comes back (js/inboxpanel.js, as a notification's Open chat).
 * @param {Tab} tab
 * @param {SentPrompt} sent
 * @param {Tab | undefined} child
 */
function open(tab, sent, child) {
  if (child) focusTab(child);
  else if (sent.session) emit(EVENTS.openChat, { key: sent.id, tabId: sent.id, wsId: tab.wsId, name: sent.name, profile: tab.profile, chat: { agentSession: sent.session, agentKind: sent.agent, agentFolder: sent.folder ?? null } });
}
