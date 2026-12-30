// @ts-check
// The time line beside a chat in Focus and Agentic (js/focussideitems.js, research/mockups/time-line-spans): what the chat
// and its agents did, each start with its stop, newest first. As a row for each, as every event with a line from start to
// stop, or drawn to scale; with an icon for each activity. The rules are js/timelinejobs.js's, the looks css/focustimeline.css's.

import { state, on, tabsOf, EVENTS } from './store.js';
import { escapeHtml, formatWhen } from './ui.js';
import { AGENT_STATE } from './constants.js';
import { MINUTE_MS, HOUR_MS } from './util.js';
import { clockOf } from './compactlines.js';
import { familyInFront } from './focusviewrules.js';
import { NEWS, lanesOf } from './agenticrules.js';
import { newsOf } from './chatnews.js';
import { nameOf, agentIconHtml, promptWords, leads } from './agentictimeline.js';
import { DOING, jobsOf, newestJobs, marksShown, timeOf, toScale } from './timelinejobs.js';
import { ANSWERED, activityIcon, activityName } from './timelineicons.js';
import { SIDE_ITEM, FORM, PART } from './focussiderules.js';
import { nameHtml, limitedHtml, showAllHtml, SHOW_ALL } from './focussiderows.js';

/** @typedef {import('./agenticrules.js').News} News */
/** @typedef {import('./timelinejobs.js').Job} Job */
/** What one drawing is made of; with: the parts that show. @typedef {{ ws: Workspace, chat: Tab, now: number, with: (part: string) => boolean, all: boolean, open?: ReadonlySet<string> }} Line */

/** A row that goes to whose news it is (data-at: when). */
export const NEWS_OF = 'data-beside-news';
/** Shown before "Show all". */
const ROWS_SHOWN = Object.freeze({ [FORM.lines]: 12, [FORM.scale]: 8 });

/** What a terminal does now. @param {string} id */
function doingOf(id) {
  const agent = state.tabs.get(id)?.agent;
  if (agent?.state === AGENT_STATE.needsInput) return DOING.wait;
  return agent?.state === AGENT_STATE.working || agent?.heldDone ? DOING.work : null;
}

// ---- Words ----

/** A length of time in a word: "<1m", "8m", "2h 5m". @param {number} ms */
function lengthOf(ms) {
  const minutes = Math.floor(ms / MINUTE_MS), hours = Math.floor(ms / HOUR_MS), rest = minutes - hours * (HOUR_MS / MINUTE_MS);
  if (!minutes) return '<1m';
  return hours ? `${hours}h${rest ? ` ${rest}m` : ''}` : `${minutes}m`;
}

/** How long a job took, its rests left out; '' when that isn't known. @param {Line} line @param {Job} job */
const tookOf = ({ now }, job) => (job.known && job.ended ? lengthOf(timeOf(job, DOING.work, now) + timeOf(job, DOING.wait, now)) : '');

/** @param {Job} job @param {(at: number) => string} write */
const rangeOf = (job, write) => `${job.known ? write(job.from) : '?'} - ${job.to === null ? 'now' : job.ended ? write(job.to) : '?'}`;

/** @param {Line} line @param {Job} job */
function nameOfJob(line, job) {
  if (!job.own) return nameOf(line, job.marks[0].one);
  const prompt = job.marks.find(({ one }) => one.kind === NEWS.prompt);
  return prompt ? promptWords(prompt.one) : activityName(ANSWERED);
}

/** All there is to say of a job, for its tooltip. @param {Line} line @param {Job} job */
function hintOf(line, job) {
  const waited = timeOf(job, DOING.wait, line.now);
  return [nameOfJob(line, job), rangeOf(job, formatWhen), tookOf(line, job) && `Worked ${lengthOf(timeOf(job, DOING.work, line.now))}${waited ? `, waited for you ${lengthOf(waited)}` : ''}`].filter(Boolean).join('\n');
}

/** The activity a kind of news stands for: a chat that's done answered. @param {Job} job @param {string} kind */
const activityOf = (job, kind) => (job.own && kind === NEWS.done ? ANSWERED : kind);

/** News in its own words. @param {Job} job @param {News} one */
function wordsOf(job, one) {
  if (one.kind === NEWS.prompt && !job.own) return promptWords(one);
  return (one.kind === NEWS.commit && one.text) || activityName(activityOf(job, one.kind));
}

/** @param {Line} line @param {Job} job */
const agentHtml = (line, job) => (job.own || !line.with(PART.agents) ? '' : `<span class="tl-agent">${agentIconHtml(line, job.marks[0].one)}</span>`);
/** What makes a row go to a terminal then, or not when there's none. @param {Line} line @param {News} one */
const goes = (line, one) => `${NEWS_OF}="${escapeHtml(one.tab)}" data-at="${one.at}"${leads(line, one) ? '' : ' disabled'}`;
const timeHtml = (/** @type {number} */ at) => `<small title="${escapeHtml(formatWhen(at))}">${escapeHtml(clockOf(at))}</small>`;

// ---- One row for each ----

/** @param {Line} line @returns {(job: Job) => string} */
const jobHtml = line => job => {
  const key = `${SIDE_ITEM.timeline}:${job.id}`, open = !!line.open?.has(key), times = line.with(PART.times);
  const steps = open ? marksShown(job, mark => mark.again || mark.one.kind !== NEWS.again).reverse().map(({ one }) =>
    `<button class="beside-row" ${goes(line, one)} title="${escapeHtml(one.text || wordsOf(job, one))}">${activityIcon(activityOf(job, one.kind))}${nameHtml(wordsOf(job, one))}${times ? timeHtml(one.at) : ''}</button>`).join('') : '';
  return `<button class="beside-row tl-job" ${SHOW_ALL}="${escapeHtml(key)}" aria-expanded="${open}" title="${escapeHtml(hintOf(line, job))}">${activityIcon(activityOf(job, job.stands))}`
    + `<span class="tl-what">${nameHtml(nameOfJob(line, job))}${times ? `<small>${escapeHtml(rangeOf(job, clockOf))}</small>` : ''}</span>${agentHtml(line, job)}<small>${escapeHtml(tookOf(line, job))}</small></button>`
    + (steps && `<div class="beside-parts">${steps}</div>`);
};

/** @param {Line} line @param {Job[]} jobs */
const jobsHtml = (line, jobs) => limitedHtml(SIDE_ITEM.timeline, newestJobs(jobs), jobHtml(line), { all: line.all });

// ---- A line from start to stop ----

/** The lines: as many beside each other at most, how far apart, where the first is, how tall a row is, and half a stop's width. */
const LANES = Object.freeze({ most: 4, step: 8, first: 4, height: 26, cap: 3 });

/** @typedef {{ job: Job, one: News, after: string | null, before: string | null, first: boolean, last: boolean }} Event before: what its terminal did until then; first, last: of its job */

/** Every event that shows, newest first. @param {Job[]} jobs @returns {Event[]} */
const eventsOf = jobs => jobs.flatMap(job => {
  const marks = marksShown(job, ({ one, again }) => again || (one.kind !== NEWS.again && (job.own || one.kind !== NEWS.prompt)));
  return marks.map(({ one, after }, i) => ({ job, one, after, before: marks[i - 1]?.after ?? null, first: i === 0, last: i === marks.length - 1 }));
}).reverse().sort((a, b) => b.one.at - a.one.at);

/**
 * What draws the lines beside each row: what a terminal did after its event is above the row's middle, what before, under it.
 * @param {Event[]} events
 */
function linesOf(events) {
  // One that goes on reaches the top: it takes a row there while the lanes are given out.
  const going = [...new Set(events.filter(e => e.job.to === null).map(e => e.job))], extra = going.length;
  const lanes = lanesOf([...going, ...events.map(e => e.job)].map(job => /** @type {News} */ ({ ...job.marks[0].one, tab: job.id })), '', LANES.most);
  const { height, first, step, cap } = LANES, middle = height / 2, drawn = [...lanes].filter(([, l]) => l.lane !== null).map(([id, l]) => ({ ...l, id, x: first + (l.lane ?? 0) * step, from: l.from - extra, to: l.to - extra }));
  const width = first * 2 + Math.max(0, ...drawn.map(l => l.x - first));
  /** What each job does between the rows, going down. @type {Map<string, string | null>} */
  const doing = new Map(going.map(job => [job.id, job.doing]));
  const path = (/** @type {number} */ x, /** @type {number} */ from, /** @type {number} */ to, /** @type {string | null} */ does) => `<path class="${does ?? 'rest'}" d="M${x} ${from}V${to}"/>`;
  return (/** @type {Event} */ e, /** @type {number} */ i) => {
    const above = doing.get(e.job.id) ?? null;
    doing.set(e.job.id, e.before);
    const lines = drawn.filter(l => l.from <= i && i <= l.to).map(({ id, x }) => {
      if (id !== e.job.id) return path(x, 0, height, doing.get(id) ?? null);
      const goesOn = e.last && e.job.to === null, stop = `M${x - cap} ${middle + 0.5}h${cap * 2}`;
      return (e.last && !goesOn ? '' : path(x, 0, middle, e.last ? above : e.after)) + (e.first ? '' : path(x, middle, height, e.before))
        + ((e.first && e.job.known) || (e.last && !goesOn) ? `<path class="cap" d="${stop}"/>` : '') + (e.first && !e.job.known ? path(x, middle, height, 'lost') : '');
    }).join('');
    return `<svg class="tl-lines" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${lines}</svg>`;
  };
}

/** @param {Line} line @param {Job[]} jobs */
function linesHtml(line, jobs) {
  const events = eventsOf(jobs), linesFor = linesOf(events), named = new Set();
  return limitedHtml(SIDE_ITEM.timeline, events.map((e, i) => ({ e, i })), ({ e, i }) => {
    const { job, one, last } = e, prompt = job.own && one.kind === NEWS.prompt;
    // An agent's name is on its newest row, a prompt is its own.
    const isName = prompt || (!job.own && !named.has(job)), name = prompt ? promptWords(one) : isName ? nameOfJob(line, job) : wordsOf(job, one);
    const end = line.with(PART.times) ? timeHtml(one.at) : last ? `<small>${escapeHtml(tookOf(line, job))}</small>` : '';
    const agent = named.has(job) ? '' : agentHtml(line, job);
    named.add(job);
    return `<button class="beside-row tl-event${isName ? ' named' : ''}" ${goes(line, one)} title="${escapeHtml(`${wordsOf(job, one)}\n${hintOf(line, job)}`)}">${linesFor(e, i)}${activityIcon(activityOf(job, one.kind))}${nameHtml(name)}${agent}${end}</button>`;
  }, { all: line.all, most: ROWS_SHOWN[FORM.lines] });
}

// ---- Drawn to scale ----

const SCALE = Object.freeze({ perMinute: 4, least: 28, rest: 6, gap: 26 });
/** Two times closer than this would lie on each other. */
const TIME_HEIGHT = 14;
/** Percent. */
const WHOLE = 100;

const place = (/** @type {{ top: number, height: number }} */ { top, height }) => `top:${Math.round(top)}px;height:${Math.round(height)}px`;

/** @param {Line} line @param {import('./timelinejobs.js').Block} block */
function blockHtml(line, { job, column, columns, waits, from, to, ...span }) {
  // Its prompt: the agent may have written it down a moment after it began.
  const width = WHOLE / columns, one = job.marks.find(m => m.one.kind === NEWS.prompt && m.one.at >= from && m.one.at <= to)?.one ?? { ...job.marks[0].one, at: from };
  const waited = waits.map(w => `<i class="tl-wait" style="${place({ ...w, top: w.top - span.top })}"></i>`).join('');
  return `<button class="tl-block ${job.stands}${job.known && job.ended ? '' : ' lost'}" ${goes(line, one)} title="${escapeHtml(hintOf(line, job))}" style="${place({ ...span, height: span.height - 2 })};left:${column * width}%;width:calc(${width}% - 2px)">`
    + `${waited}${activityIcon(activityOf(job, job.stands))}${nameHtml(nameOfJob(line, job))}${agentHtml(line, job)}<small>${escapeHtml(tookOf(line, job))}</small></button>`;
}

/** @param {Line} line @param {Job[]} jobs */
function scaleHtml(line, jobs) {
  const most = ROWS_SHOWN[FORM.scale], newest = newestJobs(jobs), more = newest.length > most + 1, shown = more && !line.all ? newest.slice(0, most) : newest;
  const { height, blocks, cuts, times } = toScale(shown, line.now, SCALE);
  let last = -TIME_HEIGHT;
  const clocks = line.with(PART.times) ? times.map(({ at, top }) => {
    if (top - last < TIME_HEIGHT) return '';
    last = top;
    return `<small style="top:${Math.round(top)}px" title="${escapeHtml(formatWhen(at))}">${at === line.now ? 'now' : escapeHtml(clockOf(at))}</small>`;
  }).join('') : '';
  const rests = cuts.map(({ took, ...span }) => `<div class="tl-cut" style="${place(span)}">${lengthOf(took)} with nothing</div>`).join('');
  return `<div class="tl-scale" style="height:${Math.round(height)}px">${clocks && `<div class="tl-times">${clocks}</div>`}<div class="tl-blocks">${rests}${blocks.map(block => blockHtml(line, block)).join('')}</div></div>`
    + (more ? showAllHtml(SIDE_ITEM.timeline, newest.length, line.all) : '');
}

/** @type {Readonly<Record<string, (line: Line, jobs: Job[]) => string>>} */
const DRAWN = Object.freeze({ [FORM.jobs]: jobsHtml, [FORM.lines]: linesHtml, [FORM.scale]: scaleHtml });

/** Counts what the time line can change with: a working agent's chat is drawn several times a second, and most of that is none of it. */
let changes = 0;
for (const event of [EVENTS.sidebar, EVENTS.agent, EVENTS.tab, EVENTS.tabClosed, EVENTS.workspaces, EVENTS.scheduleClock]) on(event, () => { changes++; });
/** What was drawn last, by the terminal it stands beside. @type {WeakMap<Tab, { key: string, html: string }>} */
const drawn = new WeakMap();

/** @param {import('./focussiderows.js').SideContext} c */
export function timeLineBesideHtml(c) {
  const { tab, ws, form, off = [], all, open } = c, key = JSON.stringify([changes, ws.id, ws.remote, form, off, all, [...(open ?? [])]]), had = drawn.get(tab);
  if (had?.key === key) return had.html;
  const html = timeLineHtml(c);
  drawn.set(tab, { key, html });
  return html;
}

/** @param {import('./focussiderows.js').SideContext} c */
function timeLineHtml({ tab, ws, form, off = [], all, open }) {
  // Another computer keeps the news of its own terminals.
  const family = ws.remote ? null : familyInFront(tabsOf(ws), tab.id);
  if (!family) return '';
  const jobs = jobsOf(newsOf(family.tab, family.children), family.tab.id, doingOf);
  /** @type {Line} */
  const line = { ws, chat: family.tab, now: Date.now(), with: part => !off.includes(part), all, open };
  return jobs.length ? `<div class="tl${line.with(PART.colours) ? ' coloured' : ''}">${DRAWN[form](line, jobs)}</div>` : '';
}
