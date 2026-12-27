// @ts-check
// The two ways a run's page draws it (the user picked them): Map, members as cards joined like an org chart by the
// routes their messages take (js/teammap.js places them), a new message travelling its route; and Line, tasks as cards moving through their stages, members
// over the tasks they hold. Both only draw what the host sends (js/teamstate.js); nothing here changes a run.

import { escapeHtml, badgeHtml, BADGE_SIZE } from './ui.js';
import { TEAM_ROLE, TEAM_TASK_STATE, MEMBER_STATE, TEAM_MESSAGE, TEAM_PARTY, TEAM_AGENT, AGENT_KIND, PROFILE_ICON, RUN_STATE, TEAM_ACTION } from './constants.js';
import { places, routes, trip, hubOf, PLACE } from './teammap.js';
import { afterText, isReview } from './teamwho.js';
import { patchHtml } from './patchdom.js';
import { TEAM_ICON } from './teamicon.js';
import { waitsText } from './teamlimits.js';

/** The colour of each kind of message, as the mockups have them. @type {Readonly<Record<string, string>>} */
const KIND_COLOR = Object.freeze({
  [TEAM_MESSAGE.task]: '#8b7bff', [TEAM_MESSAGE.report]: '#7ee787', [TEAM_MESSAGE.question]: '#f2cc60', [TEAM_MESSAGE.answer]: '#f2cc60',
  [TEAM_MESSAGE.review]: '#5ec4b6', [TEAM_MESSAGE.sendBack]: '#ff8a8d', [TEAM_MESSAGE.landed]: '#7ee787', [TEAM_MESSAGE.note]: '#79c0ff',
});
/** How wide a card is at most, and the room kept between two cards in a row (px). */
const CARD_MAX_PX = 190;
const CARD_GAP_PX = 10;
/** From a card's middle to its lower edge (px, half of .tm-node's height): where a review's bracket starts. */
const CARD_HALF_PX = 27;
/** How far a review's bracket reaches under the cards (px), and how much further each next one does. */
const BRACKET_PX = 14;
const BRACKET_STEP_PX = 12;
/** A terminal shown on the page, drawn on the pixel grid at 16 px. */
const EYE_ICON = '<svg viewBox="0 0 16 16"><path d="M1.5 8.5c1.7-2.7 4-4 7-4s5.3 1.3 7 4c-1.7 2.7-4 4-7 4s-5.3-1.3-7-4z"/><circle cx="8.5" cy="8.5" r="2"/></svg>';
/** The fewest cards a row is sized for: one or two members don't get cards as wide as the Map. */
const ROW_AT_LEAST = 2;
/** What a member's card says it does, when its hook hasn't said more. */
export const DOING = Object.freeze({ starting: 'Starting', notStarted: 'Not started', needsYou: 'Needs you', working: 'Working', waiting: 'Waiting' });
/** Who a message is from when it isn't a member or you. */
const TERMILLY = 'Termilly';
/** After its trip, how long a chip stays before it goes (ms). */
const CHIP_LINGER_MS = 200;
/** The run's goal over its Map and Line: it scrolls, and keeps its place through a redraw. */
/** How many of the newest messages travel when the Map is drawn (the rest were seen on their way already). */
const RECENT = 4;
/** How long a message takes to travel its route (ms). */
const TRAVEL_MS = 1400;
/** A working member's bar; css/teammap.css moves it. */
const BAR_HTML = '<div class="tm-node-bar"><i></i></div>';

/**
 * Runs every bar by the page's clock: they cross their cards together, and one drawn anew is where the others are.
 * @param {HTMLElement} el
 */
function syncBars(el) {
  for (const bar of el.querySelectorAll('.tm-node-bar i')) for (const animation of bar.getAnimations()) animation.startTime = 0;
}

/** The Line's stages, and the task states each holds. @type {readonly { name: string, states: string[] }[]} */
const STAGES = Object.freeze([
  { name: 'Planned', states: [TEAM_TASK_STATE.planned, TEAM_TASK_STATE.ready] },
  { name: 'Building', states: [TEAM_TASK_STATE.working, TEAM_TASK_STATE.blocked, TEAM_TASK_STATE.sentBack, TEAM_TASK_STATE.failed] },
  { name: 'In review', states: [TEAM_TASK_STATE.inReview] },
  { name: 'Ready to accept', states: [TEAM_TASK_STATE.approved, TEAM_TASK_STATE.landing] },
  { name: 'Accepted', states: [TEAM_TASK_STATE.landed] },
]);

/** The Teams icon, on a 16-unit grid. */
export { TEAM_ICON } from './teamicon.js';
/** The class that fades a run's Teams icon in and out (css/teams.css). */
export const RUN_ICON_PULSE = 'pulse';
/**
 * The Teams icon on a run's row: it fades in and out while the run builds, so a running team shows at a glance. It
 * stays still when the run waits on you, so the colour that asks for you is steady.
 * @param {{ state: string } | null} run null for a run being started
 * @param {boolean} [waitsOnYou]
 */
export const runIconHtml = (run, waitsOnYou = false) =>
  `<span class="run-ic${run?.state === RUN_STATE.running && !waitsOnYou ? ` ${RUN_ICON_PULSE}` : ''}">${TEAM_ICON}</span>`;
/**
 * Whether a team splits its goal into tasks: only an Orchestrator does. Without one the goal is a single task
 * (TeamEngine's Quick fix path), so Builders at once can't put a second builder to work.
 * @param {{ role: string }[]} members
 */
export const splitsIntoTasks = members => members.some(m => m.role === TEAM_ROLE.orchestrator);
/** An icon in a line of text. @param {string} svg @param {string} [cls] */
export const iconHtml = (svg, cls = '') => `<span class="ic${cls ? ` ${cls}` : ''}">${svg}</span>`;

/** Each agent a member can be: its name, and the badge picture its terminals have (js/badgeicons.js). */
export const TEAM_AGENT_LOOK = Object.freeze({
  [TEAM_AGENT.claude]: Object.freeze({ name: AGENT_KIND.claudeName, icon: PROFILE_ICON.claude }),
  [TEAM_AGENT.codex]: Object.freeze({ name: AGENT_KIND.codexName, icon: PROFILE_ICON.codex }),
  [TEAM_AGENT.copilot]: Object.freeze({ name: AGENT_KIND.copilotName, icon: PROFILE_ICON.copilot }),
  [TEAM_AGENT.openCode]: Object.freeze({ name: AGENT_KIND.openCodeName, icon: PROFILE_ICON.openCode }),
});
/** The class every member's agent badge has, beside its size. */
const AGENT_BADGE_CLASS = 'tm-agent';

/** An agent as its badge, as its terminals show it. @param {string} agent */
export function agentBadge(agent) {
  const look = /** @type {Record<string, { name: string, icon: string }>} */ (TEAM_AGENT_LOOK)[agent] ?? TEAM_AGENT_LOOK[TEAM_AGENT.claude];
  return badgeHtml({ icon: look.icon }, `${BADGE_SIZE.small} ${AGENT_BADGE_CLASS}`, look.name);
}

/** How many lines were added and removed. @param {import('./teamstate.js').ChangeCount} c */
export const linesHtml = c => `<span class="tm-add">+${c.added}</span> <span class="tm-del">-${c.removed}</span>`;

/** What a click on the card of a member with a terminal does, said on the card under the pointer. */
const CARD_DOES = Object.freeze({ show: 'Show terminal', hide: 'Hide terminal' });
/** What a member does now, when its hook hasn't said. @param {import('./teamstate.js').RunMember} m */
function doingOf(m) {
  if (m.state === MEMBER_STATE.off) return m.task ? DOING.starting : DOING.notStarted;
  return m.state === MEMBER_STATE.asking ? DOING.needsYou : m.state === MEMBER_STATE.working ? DOING.working : DOING.waiting;
}

/**
 * One member's card: who it is, what it does now and its task. With a terminal the whole card is the button that shows
 * it on the page or takes it off, and an eye in its corner says it's shown.
 * @param {import('./teamstate.js').RunMember} m
 * @param {[number, number]} at
 * @param {string} width its width, as the row it's in leaves room for
 * @param {boolean} open it has a terminal
 * @param {string} waits until when it waits for a usage limit; empty when it doesn't
 */
function card(m, at, width, open, waits) {
  const tag = open ? 'button' : 'div';
  const doing = escapeHtml(waits || m.doing || doingOf(m));
  // Read out, the button has one name whatever it shows under the pointer.
  const button = open ? ` data-tm="${TEAM_ACTION.show}" aria-pressed="${m.shown}" aria-label="Terminal of ${escapeHtml(m.name)}" aria-description="${doing}"` : '';
  const does = open ? `<div class="tm-card-does">${m.shown ? CARD_DOES.hide : CARD_DOES.show}</div>` : '';
  return `<${tag} class="tm-node st-${m.state}" data-member="${escapeHtml(m.id)}" style="left:${at[0] * 100}%;top:${at[1] * 100}%;width:${width}"${button}>
    <div class="tm-card-text"><div class="tm-card-name">${agentBadge(m.agent)}<span class="tm-card-who">${escapeHtml(m.name)}</span>${m.task ? `<span class="tm-tnum">#${m.task}</span>` : ''}</div>
    <div class="tm-card-doing">${doing}</div>${does}</div>${open && m.shown ? iconHtml(EYE_ICON, 'tm-card-eye') : ''}${m.state === MEMBER_STATE.working ? BAR_HTML : ''}</${tag}>`;
}

/** A fraction of the Map's size as CSS. @param {number} n */
const pct = n => `${n * 100}%`;

/**
 * A review: a bracket under the row from the builder's card to the Reviewer's. No words: the Reviewer's card names the
 * task. Each further one reaches lower, so two don't lie on each other.
 * @param {import('./teammap.js').Review} review
 * @param {number} deeper how many brackets are drawn before it
 */
const bracketHtml = (review, deeper) => `<div class="tm-bracket" style="left:${pct(review.left)};width:${pct(review.right - review.left)};top:calc(${pct(PLACE.row)} + ${CARD_HALF_PX}px);height:${BRACKET_PX + deeper * BRACKET_STEP_PX}px"></div>`;

/** Your card. @param {import('./teammap.js').Point} at @param {string} youAsked what waits on you; empty when nothing does */
const youCard = (at, youAsked) => `<div class="tm-node you st-${youAsked ? MEMBER_STATE.asking : MEMBER_STATE.waiting}" style="left:${pct(at[0])};top:${pct(at[1])};width:min(${CARD_MAX_PX}px, ${pct(PLACE.you * 2)})"><div class="tm-card-text"><div class="tm-card-name">You</div><div class="tm-card-doing">${escapeHtml(youAsked || 'Nothing needs you')}</div></div></div>`;

/**
 * Draws the Map into `el`, and sends the messages that came since `seen` along their routes. Drawn again it's
 * patched, not replaced: the card with the keyboard stays mounted (replaced between Space down and up, it would never
 * be pressed), and the messages on their way, kept beside what's patched, go on.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ seen: number, youAsked: string, hasTerminal?: (member: string) => boolean }} shows seen: how many of the
 * run's messages were drawn before; youAsked: what waits on you, as your card says it, empty when nothing does
 */
export function drawMap(el, run, { seen, youAsked, hasTerminal = () => false }) {
  const at = places(run.members);
  const hub = hubOf(run.members);
  const drawn = routes(run.members, at, !!youAsked, run.tasks);
  const lines = drawn.lines.map(({ from, to, kind }) => `<line class="r-${kind}" x1="${pct(from[0])}" y1="${pct(from[1])}" x2="${pct(to[0])}" y2="${pct(to[1])}"/>`).join('');
  // A row's cards share its width: everyone but the hub is in it.
  const across = Math.max(ROW_AT_LEAST, run.members.length - (hub === TEAM_PARTY.you ? 0 : 1));
  const width = `min(${CARD_MAX_PX}px, calc(${100 / (across + 1)}% - ${CARD_GAP_PX}px))`;
  const html = `<svg class="tm-routes">${lines}</svg><div class="tm-brackets">${drawn.reviews.map(bracketHtml).join('')}</div>${run.members.map(m => card(m, at.get(m.id) ?? [PLACE.middle, PLACE.row], width, hasTerminal(m.id), waitsText(run, m))).join('')}
    ${youCard(at.get(TEAM_PARTY.you) ?? [PLACE.middle, PLACE.top], youAsked)}`;
  const map = /** @type {HTMLElement | null} */ (el.querySelector('.tm-map'));
  if (map) patchHtml(map, html);
  else el.innerHTML = `<div class="tm-canvas"><div class="tm-map">${html}</div></div>`;
  syncBars(el);
  const canvas = /** @type {HTMLElement} */ (el.querySelector('.tm-canvas'));
  // Termilly's own messages have no card: they come from and go to yours.
  const cardOf = (/** @type {string} */ id) => (at.has(id) ? id : TEAM_PARTY.you);
  for (const msg of run.messages.slice(seen).slice(-RECENT)) travel(canvas, trip(at, hub, cardOf(msg.from), cardOf(msg.to)), msg);
}

/** The last part of a folder's path: its name. @param {string} folder */
const baseName = folder => folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? folder;

/**
 * Where a run works, for its bar: its team, folder and branch, in one line.
 * @param {import('./teamstate.js').TeamRun} run
 */
export const runPlaceHtml = run => `<span title="${escapeHtml(run.members.map(m => m.name).join(', '))}">${escapeHtml(run.team.name)}</span><span title="${escapeHtml(run.folder)}">${escapeHtml(baseName(run.folder))}</span><span title="The team branch: accepted tasks go here; nothing is pushed">${escapeHtml(run.teamBranch)}</span>`;

/**
 * When a chip is at each corner of its trip, from 0 to 1: by how far along the trip the corner is in the Map's own
 * size (the routes are in fractions of a Map that is wider than it is tall).
 * @param {HTMLElement} el
 * @param {import('./teammap.js').Point[]} corners
 */
function timesOf(el, corners) {
  const far = corners.map((p, i) => (i ? Math.hypot((p[0] - corners[i - 1][0]) * el.clientWidth, (p[1] - corners[i - 1][1]) * el.clientHeight) : 0));
  const whole = far.reduce((sum, n) => sum + n, 0) || 1;
  let gone = 0;
  return far.map(n => { gone += n; return gone / whole; });
}

/**
 * A message as a chip moving along the routes from its sender's card to its receiver's.
 * @param {HTMLElement} el
 * @param {import('./teammap.js').Point[]} corners the trip's corners, both ends included; none when there is no trip
 * @param {import('./teamstate.js').TeamMessage} msg
 */
function travel(el, corners, msg) {
  const last = corners.at(-1);
  if (!last || corners.length === 1) return;
  const chip = document.createElement('div');
  chip.className = 'tm-chip';
  chip.style.color = KIND_COLOR[msg.kind] ?? KIND_COLOR.note;
  chip.textContent = msg.text;
  chip.style.left = pct(last[0]);
  chip.style.top = pct(last[1]);
  el.append(chip);
  const times = timesOf(el, corners);
  chip.animate(corners.map((p, i) => ({ left: pct(p[0]), top: pct(p[1]), offset: times[i] })), { duration: TRAVEL_MS, easing: 'ease-in-out' });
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
      // A specialist's task has no member on it before it starts and once it's in: the plan's assignee is named all the same.
      const member = run.members.find(m => m.id === t.member) ?? run.members.find(m => m.specialist && m.name === t.who);
      const reviews = isReview(t) && t.state === TEAM_TASK_STATE.planned ? `<span class="tm-task-after">${afterText(t)}</span>` : '';
      return `<div class="tm-task s-${t.state}"><div class="tm-task-title"><span class="tm-tnum">#${t.number}</span> ${escapeHtml(t.title)}</div>
        <div class="tm-task-who">${member ? `${agentBadge(member.agent)} ${escapeHtml(member.name)}` : escapeHtml(stateWord(t.state))}${reviews}</div></div>`;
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
    case TEAM_TASK_STATE.approved: return 'Ready to accept';
    case TEAM_TASK_STATE.landing: return 'Accepting';
    case TEAM_TASK_STATE.landed: return 'Accepted';
    default: return 'Building';
  }
}
