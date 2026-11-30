// @ts-check
// Where the Map puts a run's members and the routes between them (the Elbow look the user picked): you beside the
// Orchestrator on top, everyone it hands work to in one row under it, joined like an org chart by a trunk, a bar and
// a drop each. Without an Orchestrator you are on top. Only places and routes, as fractions of the Map's size:
// js/teamviews.js draws them.

import { TEAM_ROLE, MEMBER_STATE, TEAM_PARTY } from './constants.js';

/** Where things sit on the Map, as fractions of its size: you and the hub on `top`, the members on `row`, the bar between. */
export const PLACE = Object.freeze({ middle: 0.5, you: 0.17, top: 0.2, bar: 0.47, row: 0.74 });
/** What a route carries now, which is how it's drawn. */
export const ROUTE = Object.freeze({ quiet: 'quiet', working: 'working', asking: 'asking', review: 'review' });

/** @typedef {[number, number]} Point */
/** @typedef {{ from: Point, to: Point, kind: string }} RouteLine */
/** @typedef {{ left: number, right: number, task: number, bracket: boolean }} Review */
/** @typedef {{ id: string, role: string, state: string, task: number | null }} Placed what the Map needs of a member */
/** @typedef {{ number: number, member: string | null }} Held what the Map needs of a task: who holds it (its builder, while it's reviewed too) */

/** The Orchestrator, when the team has one. @param {Placed[]} members */
const orchestratorOf = members => members.find(m => m.role === TEAM_ROLE.orchestrator);
/** Everyone in the row: all but the Orchestrator. @param {Placed[]} members */
const rowOf = members => { const top = orchestratorOf(members); return members.filter(m => m !== top); };

/** Who the routes start from: the Orchestrator, or you in a team without one. @param {Placed[]} members */
export const hubOf = members => orchestratorOf(members)?.id ?? TEAM_PARTY.you;

/**
 * Where each card sits.
 * @param {Placed[]} members
 * @returns {Map<string, Point>}
 */
export function places(members) {
  /** @type {Map<string, Point>} */
  const at = new Map();
  const top = orchestratorOf(members);
  const row = rowOf(members);
  at.set(TEAM_PARTY.you, [top ? PLACE.you : PLACE.middle, PLACE.top]);
  if (top) at.set(top.id, [PLACE.middle, PLACE.top]);
  row.forEach((m, i) => at.set(m.id, [(i + 1) / (row.length + 1), PLACE.row]));
  return at;
}

/** A line, unless it has no length. @param {Point} from @param {Point} to @param {string} kind @returns {RouteLine[]} */
const line = (from, to, kind) => (from[0] === to[0] && from[1] === to[1] ? [] : [{ from, to, kind }]);

/** The route from the hub to one member: down the trunk, along the bar, down the drop. @param {number} hubX @param {number} x @param {string} kind */
const routeTo = (hubX, x, kind) => [
  ...line([hubX, PLACE.top], [hubX, PLACE.bar], kind), ...line([hubX, PLACE.bar], [x, PLACE.bar], kind), ...line([x, PLACE.bar], [x, PLACE.row], kind)];

/**
 * The reviews going on: each Reviewer at work with the builder of the task it reviews. The builder is who holds the
 * task (the host keeps it theirs through the review), not who works on that number now: they may have moved on.
 * @param {Placed[]} row
 * @param {Map<string, Point>} at
 * @param {Held[]} tasks
 * @returns {Review[]}
 */
function reviewsOf(row, at, tasks) {
  /** @type {Review[]} */
  const found = [];
  row.forEach((reviewer, i) => {
    if (reviewer.role !== TEAM_ROLE.reviewer || reviewer.state !== MEMBER_STATE.working || reviewer.task === null) return;
    const builder = tasks.find(t => t.number === reviewer.task)?.member;
    const built = row.findIndex(m => m.id === builder);
    if (built < 0 || built === i) return;
    const ends = [at.get(row[built].id)?.[0] ?? 0, at.get(reviewer.id)?.[0] ?? 0].sort((a, b) => a - b);
    found.push({ left: ends[0], right: ends[1], task: reviewer.task, bracket: Math.abs(built - i) > 1 });
  });
  return found;
}

/**
 * The routes to draw, the quiet ones first so those in use lie over them, and the reviews going on.
 * @param {Placed[]} members
 * @param {Map<string, Point>} at
 * @param {boolean} youAsked something waits on you
 * @param {Held[]} tasks the run's tasks
 * @returns {{ lines: RouteLine[], reviews: Review[] }}
 */
export function routes(members, at, youAsked, tasks) {
  const row = rowOf(members);
  const hub = at.get(hubOf(members)) ?? [PLACE.middle, PLACE.top];
  const you = at.get(TEAM_PARTY.you) ?? hub;
  const xs = row.map(m => at.get(m.id)?.[0] ?? PLACE.middle);
  const quiet = row.length ? [
    ...line([hub[0], PLACE.top], [hub[0], PLACE.bar], ROUTE.quiet),
    ...line([Math.min(hub[0], ...xs), PLACE.bar], [Math.max(hub[0], ...xs), PLACE.bar], ROUTE.quiet),
    ...xs.flatMap(x => line([x, PLACE.bar], [x, PLACE.row], ROUTE.quiet))] : [];
  const inUse = (/** @type {string} */ state, /** @type {string} */ kind) => row.flatMap((m, i) => (m.state === state ? routeTo(hub[0], xs[i], kind) : []));
  const reviews = reviewsOf(row, at, tasks);
  return {
    lines: [...line(you, hub, youAsked ? ROUTE.asking : ROUTE.quiet), ...quiet, ...inUse(MEMBER_STATE.working, ROUTE.working), ...inUse(MEMBER_STATE.asking, ROUTE.asking),
      ...reviews.filter(r => !r.bracket).flatMap(r => line([r.left, PLACE.row], [r.right, PLACE.row], ROUTE.review))],
    reviews,
  };
}

/** A path without a point twice in a row or one in the middle of a straight stretch. @param {Point[]} points */
function tidy(points) {
  const once = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  return once.filter((p, i) => {
    const before = once[i - 1], after = once[i + 1];
    return !before || !after || !((before[0] === p[0] && p[0] === after[0]) || (before[1] === p[1] && p[1] === after[1]));
  });
}

/** From a card on top to the bar under the hub: along the top line to the hub, down its trunk. @param {Point} from @param {Point} hub @returns {Point[]} */
const down = (from, hub) => [from, hub, [hub[0], PLACE.bar]];

/**
 * The way a message goes from one card to another, along the routes.
 * @param {Map<string, Point>} at
 * @param {string} hubId
 * @param {string} from
 * @param {string} to
 * @returns {Point[]} the corners it turns at, both ends included; empty when there is no trip
 */
export function trip(at, hubId, from, to) {
  const a = at.get(from), b = at.get(to), hub = at.get(hubId);
  if (!a || !b || !hub || from === to) return [];
  const onTop = (/** @type {Point} */ p) => p[1] === PLACE.top;
  if (onTop(a) && onTop(b)) return [a, b];
  /** @type {Point[]} */
  const up = onTop(a) ? down(a, hub) : [a, [a[0], PLACE.bar]];
  /** @type {Point[]} */
  const rest = onTop(b) ? down(b, hub).reverse() : [[b[0], PLACE.bar], b];
  return tidy([...up, ...rest]);
}
