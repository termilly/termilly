// @ts-check
// Questions an agent asks through Termilly (notify_user, js/questions.js) in its Chat (js/compact.js): a card at the end
// for each one waiting, with the permission card's look and number keys. It's the same question as in the notification
// center: answered in either place, both close. Once answered, and for an update, it's one line, until the chat moves on.

import { emit, EVENTS } from './store.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { QUESTION_KIND, QUESTION_LIMIT } from './constants.js';
import { ICONS, escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { allQuestions, answerQuestion, questionById, QUESTION_STATUS } from './questions.js';
import { ANSWER_LABEL } from './questionreply.js';

/** A question's card: data-menu tells one card from another (its scroll and typed words kept over a redraw). */
const ASK = '[data-ask]';
const PICK = '[data-ask-pick]';
const APPROVE = '[data-ask-approve]';
const KEYED = '[data-ask-key]';
const TYPED = '.cv-typed-input';
const TYPED_SEND = '.cv-typed-send';
const CENTER = '[data-ask-center]';
const LINK = '[data-ask-link]';
const DIGIT = /^[1-9]$/;
const CENTER_LABEL = 'Notification center';
const BOTH_PLACES = 'Also in the notification center. Answer in either place.';
const TYPED_PLACEHOLDER = 'Type the answer';
const SEND_TITLE = 'Send this answer';

/**
 * A numbered button of a card.
 * @param {number} key @param {string} label @param {string} attrs what it answers @param {string} [detail]
 */
const buttonHtml = (key, label, attrs, detail = '') => `<button class="cv-choice" data-ask-key="${key}" ${attrs}>`
  + `<kbd>${key}</kbd>${escapeHtml(label)}${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</button>`;

/** @param {import('./questions.js').Question} q */
function choicesHtml(q) {
  if (q.ui === QUESTION_KIND.approve) return buttonHtml(1, ANSWER_LABEL.approve, 'data-ask-approve="true"') + buttonHtml(2, ANSWER_LABEL.deny, 'data-ask-approve="false"');
  const picks = q.ui === QUESTION_KIND.options ? q.choices.map(c => ({ label: c.label, detail: c.recommended ? 'Recommended' : '' }))
    : q.suggestions.map(label => ({ label, detail: '' }));
  return picks.map((p, i) => buttonHtml(i + 1, p.label, `data-ask-pick="${escapeHtml(p.label)}"`, p.detail)).join('');
}

/** @param {import('./questions.js').Question} q */
function cardHtml(q) {
  const id = escapeHtml(q.id);
  const details = q.details ? `<div class="cv-context"><div>${escapeHtml(q.details)}</div></div>` : '';
  const typedKey = q.suggestions.length + 1;
  const typed = q.ui === QUESTION_KIND.ask ? `<div class="cv-typed" data-no-enter><kbd>${typedKey}</kbd><input class="cv-typed-input" type="text" data-ask-key="${typedKey}" maxlength="${QUESTION_LIMIT.maxAnswer}" placeholder="${TYPED_PLACEHOLDER}" spellcheck="false">`
    + `<button class="cv-typed-send" title="${SEND_TITLE}">${ICONS.send}</button></div>` : '';
  return `<div class="cv-card cq-card" data-menu="${id}" data-ask="${id}"><div class="cv-question">${escapeHtml(q.title)}</div>${details}`
    + `<div class="cv-choices">${choicesHtml(q)}<button class="cv-open-terminal" data-ask-center>${CENTER_LABEL}</button></div>${typed}<div class="cq-where">${BOTH_PLACES}</div></div>`;
}

/**
 * A question once answered, or an update: one line.
 * @param {import('./questions.js').Question} q
 * @param {string} name the agent's short name
 */
function lineHtml(q, name) {
  if (q.ui === QUESTION_KIND.info) {
    const link = q.button ? `<button data-ask-link="${escapeHtml(q.button.url)}">${escapeHtml(q.button.label)}</button>` : '';
    return `<div class="cq-line cq-info"><span>${escapeHtml(q.title)}</span>${link}</div>`;
  }
  return `<div class="cq-line"><span class="cq-asked">${escapeHtml(name)} asked: ${escapeHtml(q.title)}</span><span class="cq-said">You: ${escapeHtml(q.said)}</span></div>`;
}

/** @param {Tab} tab */
const questionsOf = tab => allQuestions().filter(q => q.tabId === tab.id).reverse(); // oldest first

/**
 * What the Chat shows of its agent's questions, at its end: those answered, and updates, since its newest line,
 * then a card for each that waits.
 * @param {Tab} tab
 * @param {string} name the agent's short name
 * @param {number} newest when the Chat's newest line came (ms)
 */
export function questionsHtml(tab, name, newest) {
  const mine = questionsOf(tab);
  const done = mine.filter(q => q.status !== QUESTION_STATUS.waiting && (q.answeredAt ?? q.at) >= newest).map(q => lineHtml(q, name));
  const cards = mine.filter(q => q.status === QUESTION_STATUS.waiting).map(cardHtml);
  return [...done, ...cards].join('');
}

/** Whether the agent in this terminal waits for an answer to a question of its own. @param {Tab} tab */
export const waitingIn = tab => questionsOf(tab).some(q => q.status === QUESTION_STATUS.waiting);

/**
 * Answers a question from its card. One answered meanwhile elsewhere, or put away, is gone: its card goes at the next
 * draw, so the error that says so is let go.
 * @param {string} id
 * @param {{ pick?: string, approved?: boolean, words?: string }} given
 */
export function answerFromChat(id, given) {
  const q = questionById(id);
  if (q?.status !== QUESTION_STATUS.waiting) return;
  const reply = given.approved !== undefined ? { approved: given.approved } : { answer: (given.pick ?? given.words ?? '').trim() };
  if ('answer' in reply && !reply.answer) return;
  answerQuestion(id, reply);
}

/**
 * A digit typed in the empty prompt box: the newest card's numbered button, or its box for words. False for any other key.
 * @param {HTMLElement} view the Chat
 * @param {KeyboardEvent} e
 */
export function questionKey(view, e) {
  if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !DIGIT.test(e.key)) return false;
  const card = /** @type {HTMLElement | null} */ (view.querySelector(`${ASK}:last-of-type`));
  if (!card) return false;
  const button = /** @type {HTMLElement[]} */ ([...card.querySelectorAll(`button${KEYED}`)]).find(b => b.dataset.askKey === e.key);
  const box = /** @type {HTMLInputElement | null} */ (card.querySelector(`${TYPED}[data-ask-key="${e.key}"]`));
  if (!button && !box) return false;
  e.preventDefault();
  if (button) button.click();
  else box?.focus();
  return true;
}

/**
 * The words typed on a card, sent.
 * @param {HTMLElement} card
 */
function sendWords(card) {
  const input = /** @type {HTMLInputElement | null} */ (card.querySelector(TYPED));
  if (input) answerFromChat(/** @type {string} */ (card.dataset.ask), { words: input.value });
}

/**
 * A click on a card's button.
 * @param {HTMLElement} card
 * @param {Element} target
 */
function clickOn(card, target) {
  const id = /** @type {string} */ (card.dataset.ask);
  const pick = /** @type {HTMLElement | null} */ (target.closest(PICK));
  const approve = /** @type {HTMLElement | null} */ (target.closest(APPROVE));
  if (pick) answerFromChat(id, { pick: pick.dataset.askPick });
  else if (approve) answerFromChat(id, { approved: approve.dataset.askApprove === String(true) });
  else if (target.closest(TYPED_SEND)) sendWords(card);
  else if (target.closest(CENTER)) emit(EVENTS.openInbox, { question: id });
}

/**
 * Wires the cards and lines, which are drawn later: their clicks, and Enter in a card's box. Taken before the Chat's own
 * handlers (capture), which would take a card's buttons and box for the agent's own menu.
 * @param {HTMLElement} el the Chat
 */
export function wireQuestions(el) {
  el.addEventListener('click', e => {
    const target = targetOf(e);
    const link = /** @type {HTMLElement | null} */ (target.closest(LINK));
    if (link) send(PAGE.openUrl, { url: link.dataset.askLink ?? '' });
    const card = /** @type {HTMLElement | null} */ (target.closest(ASK));
    if (!card && !link) return;
    e.stopPropagation();
    if (card) clickOn(card, target);
  }, true);
  el.addEventListener('keydown', e => {
    const card = /** @type {HTMLElement | null} */ (targetOf(e).closest(ASK));
    if (!card || e.key !== 'Enter' || e.isComposing || !targetOf(e).closest(TYPED)) return;
    e.preventDefault();
    e.stopPropagation();
    sendWords(card);
  }, true);
}
