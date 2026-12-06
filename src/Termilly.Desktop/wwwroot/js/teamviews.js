// @ts-check
// The two ways a run's page draws it (the user picked them): Map, members as cards joined like an org chart by the
// routes their messages take (js/teammap.js places them), a new message travelling its route; and Line, tasks as cards moving through their stages, members
// over the tasks they hold. Both only draw what the host sends (js/teamstate.js); nothing here changes a run.

import { escapeHtml, badgeHtml, BADGE_SIZE, ICONS } from './ui.js';
import { TEAM_ROLE, TEAM_TASK_STATE, MEMBER_STATE, TEAM_MESSAGE, TEAM_PARTY, TEAM_AGENT, AGENT_KIND, PROFILE_ICON, RUN_STATE } from './constants.js';
import { places, routes, trip, hubOf, PLACE } from './teammap.js';

/** The colour of each kind of message, as the mockups have them. @type {Readonly<Record<string, string>>} */
const KIND_COLOR = Object.freeze({
  [TEAM_MESSAGE.task]: '#8b7bff', [TEAM_MESSAGE.report]: '#7ee787', [TEAM_MESSAGE.question]: '#f2cc60', [TEAM_MESSAGE.answer]: '#f2cc60',
  [TEAM_MESSAGE.review]: '#5ec4b6', [TEAM_MESSAGE.sendBack]: '#ff8a8d', [TEAM_MESSAGE.landed]: '#7ee787', [TEAM_MESSAGE.note]: '#79c0ff',
});
const KIND_LABEL = Object.freeze({ task: 'Task', report: 'Report', question: 'Question', review: 'Review', sendback: 'Sent back' });
/** How wide a card is at most, and the room kept between two cards in a row (px). */
const CARD_MAX_PX = 190;
const CARD_GAP_PX = 10;
/** From a card's middle to its lower edge (px): where a review's bracket starts under the row. */
const CARD_HALF_PX = 30;
/** The fewest cards a row is sized for: one or two members don't get cards as wide as the Map. */
const ROW_AT_LEAST = 2;
/** What a member's card says it does, when its hook hasn't said more. */
export const DOING = Object.freeze({ starting: 'Starting', notStarted: 'Not started', needsYou: 'Needs you', working: 'Working', waiting: 'Waiting' });
/** Who a message is from when it isn't a member or you. */
const TERMILLY = 'Termilly';
/** After its trip, how long a chip stays before it goes (ms). */
const CHIP_LINGER_MS = 200;
/** The run's goal over its Map and Line: it scrolls, and keeps its place through a redraw. */
const INTRO_GOAL = 'tm-intro-goal';
/** What Line says while the Orchestrator plans the run. */
const PLANNING_TEXT = 'The Orchestrator is planning the run. The plan shows here when it\'s ready.';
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
  { name: 'Ready to accept', states: [TEAM_TASK_STATE.approved, TEAM_TASK_STATE.landing] },
  { name: 'Accepted', states: [TEAM_TASK_STATE.landed] },
]);

/** The Teams icon, on a 16-unit grid. */
export const TEAM_ICON = '<svg viewBox="0 0 16 16"><circle cx="6" cy="5.5" r="2"/><path d="M2.5 13.5c0-2 1.5-3.5 3.5-3.5s3.5 1.5 3.5 3.5"/><circle cx="11.5" cy="6.5" r="1.5"/><path d="M11 10c1.5 0 2.5 1.3 2.5 3.5"/></svg>';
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
});
/** The class every member's agent badge has, beside its size. */
const AGENT_BADGE_CLASS = 'tm-agent';

/** An agent as its badge, as its terminals show it (large on the Map). @param {string} agent @param {boolean} [big] */
export function agentBadge(agent, big = false) {
  const look = TEAM_AGENT_LOOK[agent === TEAM_AGENT.codex ? TEAM_AGENT.codex : TEAM_AGENT.claude];
  return badgeHtml({ icon: look.icon }, `${big ? BADGE_SIZE.large : BADGE_SIZE.small} ${AGENT_BADGE_CLASS}`, look.name);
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

/** A fraction of the Map's size as CSS. @param {number} n */
const pct = n => `${n * 100}%`;

/** What a review's line or bracket says. @param {import('./teammap.js').Review} review */
const reviewText = review => `reviewing #${escapeHtml(String(review.task))}`;

/**
 * A review between two members that aren't neighbours: a bracket under the row, naming the task.
 * @param {import('./teammap.js').Review} review
 */
const bracketHtml = review => `<div class="tm-bracket" style="left:${pct(review.left)};width:${pct(review.right - review.left)};top:calc(${pct(PLACE.row)} + ${CARD_HALF_PX}px)"><span>${reviewText(review)}</span></div>`;

/**
 * A review between neighbours is a line between their cards (js/teammap.js); this names its task over the line.
 * @param {import('./teammap.js').Review} review
 */
const reviewLabel = review => `<text class="tm-route-label" x="${pct((review.left + review.right) / 2)}" y="${pct(PLACE.row)}" dy="-8" text-anchor="middle">${reviewText(review)}</text>`;

/** Your card. @param {import('./teammap.js').Point} at @param {boolean} youAsked something waits on you */
const youCard = (at, youAsked) => `<div class="tm-node you st-${youAsked ? MEMBER_STATE.asking : MEMBER_STATE.waiting}" style="left:${pct(at[0])};top:${pct(at[1])};width:min(${CARD_MAX_PX}px, ${pct(PLACE.you * 2)})"><span class="tm-sq you">You</span><div class="tm-card-text"><div class="tm-card-name">You</div><div class="tm-card-doing">${youAsked ? 'Something needs you' : 'Nothing needs you'}</div></div></div>`;

/**
 * Draws the Map into `el`, and sends the messages that came since `seen` along their routes.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 * @param {number} seen how many of the run's messages were drawn before
 * @param {boolean} youAsked something waits on you
 */
export function drawMap(el, run, seen, youAsked) {
  const at = places(run.members);
  const hub = hubOf(run.members);
  const drawn = routes(run.members, at, youAsked, run.tasks);
  const lines = drawn.lines.map(({ from, to, kind }) => `<line class="r-${kind}" x1="${pct(from[0])}" y1="${pct(from[1])}" x2="${pct(to[0])}" y2="${pct(to[1])}"/>`).join('');
  const near = drawn.reviews.filter(r => !r.bracket), apart = drawn.reviews.filter(r => r.bracket);
  // A row's cards share its width: everyone but the hub is in it.
  const across = Math.max(ROW_AT_LEAST, run.members.length - (hub === TEAM_PARTY.you ? 0 : 1));
  const width = `min(${CARD_MAX_PX}px, calc(${100 / (across + 1)}% - ${CARD_GAP_PX}px))`;
  const goalAt = goalScrolled(el, run);
  el.innerHTML = `${introHtml(run)}<div class="tm-canvas"><svg class="tm-routes">${lines}${near.map(reviewLabel).join('')}</svg>${apart.map(bracketHtml).join('')}${run.members.map(m => card(m, at.get(m.id) ?? [PLACE.middle, PLACE.row], width)).join('')}
    ${youCard(at.get(TEAM_PARTY.you) ?? [PLACE.middle, PLACE.top], youAsked)}</div>
    <div class="tm-mapfoot"><div class="tm-legend">${Object.entries(KIND_LABEL).map(([k, label]) => `<span><i style="background:${KIND_COLOR[k]}"></i>${label}</span>`).join('')}</div></div>`;
  scrollGoal(el, goalAt);
  const canvas = /** @type {HTMLElement} */ (el.querySelector('.tm-canvas'));
  // Termilly's own messages have no card: they come from and go to yours.
  const cardOf = (/** @type {string} */ id) => (at.has(id) ? id : TEAM_PARTY.you);
  for (const msg of run.messages.slice(seen).slice(-RECENT)) travel(canvas, trip(at, hub, cardOf(msg.from), cardOf(msg.to)), msg);
}

/**
 * What the run is about, over its Map and Line: its To do task's title word for word (the run's name, from the goal,
 * may be cut short), then how the Orchestrator sees it and would do it once it has planned. The task's description
 * isn't shown: the page is about the Orchestrator's reading of it.
 * @param {import('./teamstate.js').TeamRun} run
 */
function introHtml(run) {
  // The bar shows the run's name: the title only when it says more (the name cut short).
  const title = run.title?.trim();
  const titled = title && title !== run.name.trim() ? `<div class="tm-intro-title">${escapeHtml(title)}</div>` : '';
  const note = run.planNote?.trim();
  const noted = note ? `<div class="${INTRO_GOAL}" data-run="${escapeHtml(run.id)}">${escapeHtml(note)}</div>` : '';
  return titled || noted ? `<div class="tm-intro">${titled}${noted}</div>` : '';
}

/** The last part of a folder's path: its name. @param {string} folder */
const baseName = folder => folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? folder;

/**
 * Where a run works, for its bar: its team, folder and branch. Over the plan they're left out: the plan shows them.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {boolean} planned the plan is in front
 */
export function runPlaceHtml(run, planned) {
  if (planned) return '';
  return `<span class="tm-keep">${escapeHtml(run.team.name)}</span><span title="${escapeHtml(run.folder)}">${iconHtml(ICONS.folder)}<b>${escapeHtml(baseName(run.folder))}</b></span>
    <span title="The team branch: accepted tasks go here; nothing is pushed">${iconHtml(ICONS.git)}<b>${escapeHtml(run.teamBranch)}</b></span>`;
}

/**
 * How far the goal was scrolled, when it's the same run's: a redraw as the run moves on keeps your place in it.
 * @param {HTMLElement} el
 * @param {import('./teamstate.js').TeamRun} run
 */
function goalScrolled(el, run) {
  const goal = /** @type {HTMLElement | null} */ (el.querySelector(`.${INTRO_GOAL}`));
  return goal?.dataset.run === run.id ? goal.scrollTop : 0;
}

/** @param {HTMLElement} el @param {number} top */
function scrollGoal(el, top) {
  const goal = el.querySelector(`.${INTRO_GOAL}`);
  if (goal) goal.scrollTop = top;
}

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
      const member = run.members.find(m => m.id === t.member);
      const waits = t.after.length && t.state === TEAM_TASK_STATE.planned ? `<span class="tm-wait">after ${t.after.map(n => `#${n}`).join(', ')}</span>` : '';
      return `<div class="tm-task s-${t.state}"><div class="tm-task-title"><span class="tm-tnum">#${t.number}</span> ${escapeHtml(t.title)}</div>
        <div class="tm-task-who">${member ? `${agentBadge(member.agent)} ${escapeHtml(member.name)}` : escapeHtml(stateWord(t.state))}${waits}</div></div>`;
    }).join('');
    return `<div class="tm-col"><div class="tm-col-head">${stage.name} <span class="tm-count">${tasks.length}</span></div>${cards}</div>`;
  }).join('');
  const last = run.messages.at(-1);
  const goalAt = goalScrolled(el, run);
  el.innerHTML = `${introHtml(run)}${planningHtml(run)}<div class="tm-line">${columns}</div>${last ? `<div class="tm-now"><b>Now</b> ${escapeHtml(nameOf(run, last.from))} to ${escapeHtml(nameOf(run, last.to))}: ${escapeHtml(last.text)}</div>` : ''}`;
  scrollGoal(el, goalAt);
}

/**
 * While the Orchestrator plans, Line is all there is, and empty: this says it works on the plan, which shows when ready.
 * @param {{ state: string }} run
 */
const planningHtml = run => (run.state === RUN_STATE.planning
  ? `<div class="tm-planning" role="status"><span class="busy-spin"></span>${PLANNING_TEXT}</div>` : '');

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
