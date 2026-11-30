// @ts-check
// The two ways a run's page draws it (the user picked them): Map, members as cards joined by the routes their
// messages take, a new message travelling its route; and Line, tasks as cards moving through their stages, members
// over the tasks they hold. Both only draw what the host sends (js/teamstate.js); nothing here changes a run.

import { escapeHtml } from './ui.js';
import { TEAM_ROLE, TEAM_TASK_STATE, MEMBER_STATE, TEAM_MESSAGE, TEAM_PARTY, TEAM_AGENT } from './constants.js';

/** The colour of each kind of message, as the mockups have them. @type {Readonly<Record<string, string>>} */
const KIND_COLOR = Object.freeze({
  [TEAM_MESSAGE.task]: '#8b7bff', [TEAM_MESSAGE.report]: '#7ee787', [TEAM_MESSAGE.question]: '#f2cc60', [TEAM_MESSAGE.answer]: '#f2cc60',
  [TEAM_MESSAGE.review]: '#5ec4b6', [TEAM_MESSAGE.sendBack]: '#ff8a8d', [TEAM_MESSAGE.landed]: '#7ee787', [TEAM_MESSAGE.note]: '#79c0ff',
});
const KIND_LABEL = Object.freeze({ task: 'Task', report: 'Report', question: 'Question', review: 'Review', sendback: 'Sent back' });
/** Where cards sit on the Map, as fractions of its size. */
const PLACE = Object.freeze({ middle: 0.5, top: 0.16, row: 0.5, bottom: 0.84, left: 0.25, right: 0.75 });
/** How wide a card is at most, and the room kept between two cards in a row (px). */
const CARD_MAX_PX = 190;
const CARD_GAP_PX = 10;
/** What a member's card says it does, when its hook hasn't said more. */
export const DOING = Object.freeze({ starting: 'Starting', notStarted: 'Not started', needsYou: 'Needs you', working: 'Working', waiting: 'Waiting' });
/** Who a message is from when it isn't a member or you. */
const TERMILLY = 'Termilly';
/** After its trip, how long a chip stays before it goes (ms). */
const CHIP_LINGER_MS = 200;
/** How many of the newest messages travel when the Map is drawn (the rest were seen on their way already). */
const RECENT = 4;
/** How long a message takes to travel its route (ms). */
const TRAVEL_MS = 1400;
/** How long a working member's bar takes to cross its card (ms). */
const BAR_MS = 1400;

/**
 * A working member's bar, run by the clock: the Map is drawn again whenever the run changes, and a bar that started
 * anew each time would jump back to the left.
 */
const barHtml = () => `<div class="tm-node-bar"><i style="animation-duration:${BAR_MS}ms;animation-delay:-${Math.round(Date.now() % BAR_MS)}ms"></i></div>`;

/** The Line's stages, and the task states each holds. @type {readonly { name: string, states: string[] }[]} */
const STAGES = Object.freeze([
  { name: 'Planned', states: [TEAM_TASK_STATE.planned, TEAM_TASK_STATE.ready] },
  { name: 'Building', states: [TEAM_TASK_STATE.working, TEAM_TASK_STATE.blocked, TEAM_TASK_STATE.sentBack, TEAM_TASK_STATE.failed] },
  { name: 'In review', states: [TEAM_TASK_STATE.inReview] },
  { name: 'Ready to land', states: [TEAM_TASK_STATE.approved, TEAM_TASK_STATE.landing] },
  { name: 'Landed', states: [TEAM_TASK_STATE.landed] },
]);

/** The Teams icon, on a 16-unit grid. */
export const TEAM_ICON = '<svg viewBox="0 0 16 16"><circle cx="6" cy="5.5" r="2"/><path d="M2.5 13.5c0-2 1.5-3.5 3.5-3.5s3.5 1.5 3.5 3.5"/><circle cx="11.5" cy="6.5" r="1.5"/><path d="M11 10c1.5 0 2.5 1.3 2.5 3.5"/></svg>';
/** An icon in a line of text. @param {string} svg @param {string} [cls] */
export const iconHtml = (svg, cls = '') => `<span class="ic${cls ? ` ${cls}` : ''}">${svg}</span>`;

/** An agent as a small square (big on the Map). @param {string} agent @param {boolean} [big] */
export const agentBadge = (agent, big = false) => `<span class="tm-sq ${agent === TEAM_AGENT.codex ? 'cx' : 'cl'}${big ? ' big' : ''}">${agent === TEAM_AGENT.codex ? 'CX' : 'CC'}</span>`;

/**
 * Where each card sits on the Map, as fractions of its width and height, on three rows so none overlaps: the
 * Orchestrator on top, builders and the Designer across the middle, the Reviewer and you at the bottom.
 * @param {import('./teamstate.js').RunMember[]} members
 * @returns {Map<string, [number, number]>}
 */
function places(members) {
  /** @type {Map<string, [number, number]>} */
  const at = new Map();
  const middle = members.filter(m => m.role === TEAM_ROLE.builder || m.role === TEAM_ROLE.designer);
  middle.forEach((m, i) => at.set(m.id, [(i + 1) / (middle.length + 1), PLACE.row]));
  for (const m of members.filter(x => x.role === TEAM_ROLE.orchestrator)) at.set(m.id, [PLACE.middle, PLACE.top]);
  const reviewer = members.find(m => m.role === TEAM_ROLE.reviewer);
  if (reviewer) at.set(reviewer.id, [PLACE.left, PLACE.bottom]);
  at.set(TEAM_PARTY.you, [reviewer ? PLACE.right : PLACE.middle, PLACE.bottom]);
  return at;
}

/**
 * One member's card: who it is, what it does now, its task.
 * @param {import('./teamstate.js').RunMember} m
 * @param {[number, number]} at
 * @param {string} width its width, as the row it's in leaves room for
 */
function card(m, at, width) {
  const doing = m.state === MEMBER_STATE.off ? (m.task ? DOING.starting : DOING.notStarted) : m.state === MEMBER_STATE.asking ? DOING.needsYou : m.state === MEMBER_STATE.working ? DOING.working : DOING.waiting;
  return `<div class="tm-node st-${m.state}" data-member="${escapeHtml(m.id)}" style="left:${at[0] * 100}%;top:${at[1] * 100}%;width:${width}">
    ${agentBadge(m.agent, true)}<div class="tm-card-text"><div class="tm-card-name">${escapeHtml(m.name)}${m.task ? ` <span class="tm-tnum">#${m.task}</span>` : ''}</div>
    <div class="tm-card-doing">${escapeHtml(m.doing || doing)}</div></div>${barHtml()}</div>`;
}

/**
 * Draws the Map into `el`, and sends the messages that came since `seen` along their routes.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 * @param {number} seen how many of the run's messages were drawn before
 * @param {boolean} youAsked something waits on you
 */
export function drawMap(el, run, seen, youAsked) {
  const at = places(run.members);
  const you = at.get(TEAM_PARTY.you) ?? [PLACE.middle, PLACE.bottom];
  // Each card's route to the Orchestrator (or, with none, to you): straight, with one right-angled corner.
  const hub = at.get(run.members.find(m => m.role === TEAM_ROLE.orchestrator)?.id ?? TEAM_PARTY.you) ?? you;
  const pct = (/** @type {number} */ n) => `${n * 100}%`;
  const routes = [...at.values()].filter(p => p !== hub).map(([x, y]) =>
    `<line x1="${pct(x)}" y1="${pct(y)}" x2="${pct(x)}" y2="${pct(hub[1])}"/><line x1="${pct(x)}" y1="${pct(hub[1])}" x2="${pct(hub[0])}" y2="${pct(hub[1])}"/>`).join('');
  // A row's cards share its width: the widest row (builders) sets how wide each may be.
  const across = Math.max(2, run.members.filter(m => m.role === TEAM_ROLE.builder || m.role === TEAM_ROLE.designer).length);
  const width = `min(${CARD_MAX_PX}px, calc(${100 / (across + 1)}% - ${CARD_GAP_PX}px))`;
  el.innerHTML = `<div class="tm-canvas"><svg class="tm-routes">${routes}</svg>${run.members.map(m => card(m, at.get(m.id) ?? [PLACE.middle, PLACE.middle], width)).join('')}
    <div class="tm-node you st-${youAsked ? MEMBER_STATE.asking : MEMBER_STATE.waiting}" style="left:${you[0] * 100}%;top:${you[1] * 100}%;width:${width}"><span class="tm-sq big you">You</span><div class="tm-card-text"><div class="tm-card-name">You</div><div class="tm-card-doing">${youAsked ? 'Something needs you' : 'Nothing needs you'}</div></div></div></div>
    <div class="tm-mapfoot"><div class="tm-legend">${Object.entries(KIND_LABEL).map(([k, label]) => `<span><i style="background:${KIND_COLOR[k]}"></i>${label}</span>`).join('')}</div></div>`;
  const canvas = /** @type {HTMLElement} */ (el.querySelector('.tm-canvas'));
  for (const msg of run.messages.slice(seen).slice(-RECENT)) travel(canvas, at, msg);
}

/**
 * A message as a chip moving from its sender's card to its receiver's.
 * @param {HTMLElement} el
 * @param {Map<string, [number, number]>} at
 * @param {import('./teamstate.js').TeamMessage} msg
 */
function travel(el, at, msg) {
  const from = at.get(msg.from) ?? at.get(TEAM_PARTY.you);
  const to = at.get(msg.to) ?? at.get(TEAM_PARTY.you);
  if (!from || !to || from === to) return;
  const chip = document.createElement('div');
  chip.className = 'tm-chip';
  chip.style.color = KIND_COLOR[msg.kind] ?? KIND_COLOR.note;
  chip.textContent = msg.text;
  chip.style.left = `${from[0] * 100}%`;
  chip.style.top = `${from[1] * 100}%`;
  el.append(chip);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    chip.style.transition = `left ${TRAVEL_MS}ms ease-in-out, top ${TRAVEL_MS}ms ease-in-out`;
    chip.style.left = `${to[0] * 100}%`;
    chip.style.top = `${to[1] * 100}%`;
  }));
  setTimeout(() => chip.remove(), TRAVEL_MS + CHIP_LINGER_MS);
}

/**
 * A member's name, or you, or Termilly.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {string} id
 */
export const nameOf = (run, id) => run.members.find(m => m.id === id)?.name ?? (id === TEAM_PARTY.you ? 'You' : TERMILLY);

/**
 * Draws the Line into `el`: a column per stage, each task a card in its column with the member on it.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 */
export function drawLine(el, run) {
  const columns = STAGES.map(stage => {
    const tasks = run.tasks.filter(t => stage.states.includes(t.state));
    const cards = tasks.map(t => {
      const member = run.members.find(m => m.id === t.member);
      const waits = t.after.length && t.state === TEAM_TASK_STATE.planned ? `<span class="tm-wait">after ${t.after.map(n => `#${n}`).join(', ')}</span>` : '';
      return `<div class="tm-task s-${t.state}"><div class="tm-task-title"><span class="tm-tnum">#${t.number}</span> ${escapeHtml(t.title)}</div>
        <div class="tm-task-who">${member ? `${agentBadge(member.agent)} ${escapeHtml(member.name)}` : escapeHtml(stateWord(t.state))}${waits}</div></div>`;
    }).join('');
    return `<div class="tm-col"><div class="tm-col-head">${stage.name} <span class="tm-count">${tasks.length}</span></div>${cards}</div>`;
  }).join('');
  const last = run.messages.at(-1);
  el.innerHTML = `<div class="tm-line">${columns}</div>${last ? `<div class="tm-now"><b>Now</b> ${escapeHtml(nameOf(run, last.from))} to ${escapeHtml(nameOf(run, last.to))}: ${escapeHtml(last.text)}</div>` : ''}`;
}

/** What a task's state reads as. @param {string} state */
export function stateWord(state) {
  switch (state) {
    case TEAM_TASK_STATE.planned: return 'Planned';
    case TEAM_TASK_STATE.ready: return 'Ready';
    case TEAM_TASK_STATE.blocked: return 'Asked a question';
    case TEAM_TASK_STATE.sentBack: return 'Sent back';
    case TEAM_TASK_STATE.failed: return 'Failed';
    case TEAM_TASK_STATE.inReview: return 'In review';
    case TEAM_TASK_STATE.approved: return 'Ready to land';
    case TEAM_TASK_STATE.landing: return 'Landing';
    case TEAM_TASK_STATE.landed: return 'Landed';
    default: return 'Building';
  }
}
