// @ts-check
// The time line beside a chat in Focus and Agentic (js/focussideitems.js, research/mockups/time-line-spans): what the chat
// and its agents did, each start with its stop, newest first. As a row for each, as every event with a line from start to
// stop, or drawn to scale; with an icon for each activity. The rules are js/timelinejobs.js's, the looks css/focustimeline.css's.

import { state, on, tabsOf, EVENTS } from './store.js';
import { escapeHtml, formatWhen, ICONS } from './ui.js';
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
import { nameHtml, limitedHtml, showAllHtml, SHOW_ALL, FOLD, MAX_ROWS } from './focussiderows.js';
import { withPrompts } from './timelineprompts.js';
import { marksHtml, promptSays, partRow, PROMPT, READING } from './focussides.js';

/** @typedef {import('./agenticrules.js').News} News */
/** @typedef {import('./timelinejobs.js').Job} Job */
/**
 * The chat's prompts in the time line: which is which news, whose time isn't known, the one being read, and what's under it.
 * @typedef {{ tab: Tab, prompts: import('./chatprompts.js').OwnPrompt[], places: Map<News, number>, untimed: Set<News>, at: number, parts: import('./chatparts.js').ChatPart[], folded: boolean }} Contents
 */
/** What one drawing is made of; with: the parts that show. @typedef {{ ws: Workspace, chat: Tab, now: number, with: (part: string) => boolean, all: boolean, open?: ReadonlySet<string>, contents: Contents }} Line */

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

// ---- The chat's prompts ----

/** @param {Line} line @param {News} one */
const isReading = ({ contents }, one) => contents.at >= 0 && contents.places.get(one) === contents.at;
/** Whether a job has the prompt being read. @param {Line} line @param {Job} job */
const hasReading = (line, job) => job.marks.some(({ one }) => isReading(line, one));

/** A prompt of the chat as it's listed; null for other news. @param {Line} line @param {News} one */
function promptOf({ contents: { tab, prompts, places } }, one) {
  const prompt = prompts[places.get(one) ?? -1];
  return prompt ? { ...promptSays(tab, prompt), place: prompt.at } : null;
}

/** A row of the chat's prompt, with what folds the parts of its answer while it's the one being read. @param {Line} line @param {News} one @param {string} row */
function withFold(line, one, row) {
  const { parts, folded } = line.contents;
  if (!parts.length || !isReading(line, one)) return row;
  const title = folded ? 'Show the parts of the answer' : 'Hide the parts of the answer';
  return `<div class="tl-read">${row}<button class="tl-fold" ${FOLD}="${PART.contents}" aria-expanded="${!folded}" title="${title}" aria-label="${title}">${folded ? ICONS.chevronRight : ICONS.chevronDown}</button></div>`;
}

/** How many rows show, so the prompt being read is one of them. @template T @param {T[]} rows @param {number} most @param {(row: T) => boolean} reading */
const mostWith = (rows, most, reading) => Math.max(most, rows.findIndex(reading) + 1);

/** Whether the terminal of an agent's job is closed: only what it did is left of it. @param {Job} job */
const isGone = job => !job.own && !state.tabs.has(job.tab);
/** @param {Job} job */
const goneClass = job => (isGone(job) ? ' tl-closed' : '');
const CLOSED = activityName(NEWS.closed);
/** @param {Job} job */
const goneHtml = job => (isGone(job) ? `<small>${CLOSED}</small>` : '');

/** How long a job took, its rests left out; '' when that isn't known. @param {Line} line @param {Job} job */
const tookOf = ({ now }, job) => (job.known && job.ended ? lengthOf(timeOf(job, DOING.work, now) + timeOf(job, DOING.wait, now)) : '');

/** @param {Job} job @param {(at: number) => string} write */
const rangeOf = (job, write) => (!job.known && !job.ended ? '' : `${job.known ? write(job.from) : '?'} - ${job.to === null ? 'now' : job.ended ? write(job.to) : '?'}`);

/** @param {Line} line @param {Job} job */
function nameOfJob(line, job) {
  if (!job.own) return nameOf(line, job.marks[0].one);
  const prompt = job.marks.find(({ one }) => one.kind === NEWS.prompt);
  return prompt ? promptOf(line, prompt.one)?.name ?? promptWords(prompt.one) : activityName(ANSWERED);
}

/** All there is to say of a job, for its tooltip. @param {Line} line @param {Job} job */
function hintOf(line, job) {
  const waited = timeOf(job, DOING.wait, line.now);
  return [nameOfJob(line, job), isGone(job) && CLOSED, rangeOf(job, formatWhen), tookOf(line, job) && `Worked ${lengthOf(timeOf(job, DOING.work, line.now))}${waited ? `, waited for you ${lengthOf(waited)}` : ''}`].filter(Boolean).join('\n');
}

/** The activity a kind of news stands for: a chat that's done answered. @param {Job} job @param {string} kind */
const activityOf = (job, kind) => (job.own && kind === NEWS.done ? ANSWERED : kind);

/** News in its own words. @param {Line} line @param {Job} job @param {News} one */
function wordsOf(line, job, one) {
  if (one.kind === NEWS.prompt && !job.own) return promptOf(line, one)?.name ?? promptWords(one);
  return (one.kind === NEWS.commit && one.text) || activityName(activityOf(job, one.kind));
}

/** @param {Line} line @param {Job} job */
const agentHtml = (line, job) => (job.own || !line.with(PART.agents) ? '' : `<span class="tl-agent">${agentIconHtml(line, job.marks[0].one)}</span>`);
/** What makes a row go to a terminal then, or not when there's none. @param {Line} line @param {News} one */
const goes = (line, one) => { const prompt = promptOf(line, one); return prompt ? `${PROMPT}="${prompt.place}"` : `${NEWS_OF}="${escapeHtml(one.tab)}" data-at="${one.at}"${leads(line, one) ? '' : ' disabled'}`; };
/** @param {Line} line @param {News} one */
const timeHtml = ({ contents }, one) => (contents.untimed.has(one) ? '' : `<small title="${escapeHtml(formatWhen(one.at))}">${escapeHtml(clockOf(one.at))}</small>`);
/** The class of a row that's the prompt being read. @param {Line} line @param {News} one */
const readingClass = (line, one) => (isReading(line, one) ? ` ${READING}` : '');

// ---- One row for each ----

/** The parts of the answer being read, under its prompt. @param {Line} line @param {News} one */
const answerParts = (line, one) => (isReading(line, one) && !line.contents.folded ? line.contents.parts.map((part, n) => partRow(part, n)).join('') : '');
/** @param {string} rows */
const under = rows => rows && `<div class="beside-parts">${rows}</div>`;

/** What a job did, a row each, newest first. @param {Line} line @param {Job} job @param {import('./timelinejobs.js').Mark[]} marks */
const stepsHtml = (line, job, marks) => marks.toReversed().map(({ one }) => {
  const words = wordsOf(line, job, one), prompt = promptOf(line, one), name = prompt?.name ?? words;
  return withFold(line, one, `<button class="beside-row${readingClass(line, one)}" ${goes(line, one)} title="${escapeHtml(prompt?.title || one.text || words)}">${activityIcon(activityOf(job, one.kind))}${nameHtml(name)}${line.with(PART.times) ? timeHtml(line, one) : ''}</button>`) + under(answerParts(line, one));
}).join('');

/** Under a job's name: that it's closed, and its times. @param {Line} line @param {Job} job */
const underName = (line, job) => (line.with(PART.times) ? `<small>${isGone(job) ? `${CLOSED}, ` : ''}${escapeHtml(rangeOf(job, clockOf))}</small>` : goneHtml(job));

/** What says how a job stands, its name and its times. @param {Line} line @param {Job} job */
const jobInside = (line, job) => `${activityIcon(activityOf(job, job.stands))}<span class="tl-what">${nameHtml(nameOfJob(line, job))}${underName(line, job)}</span>${agentHtml(line, job)}<small>${escapeHtml(tookOf(line, job))}</small>`;

/** One of the chat's prompts: it leads there, and what was sent meanwhile is under it. @param {Line} line @param {Job} job @param {News} first */
function promptJobHtml(line, job, first) {
  const later = marksShown(job, ({ one }) => one !== first && line.contents.places.has(one));
  return withFold(line, first, `<button class="beside-row tl-job${readingClass(line, first)}" ${goes(line, first)} title="${escapeHtml(hintOf(line, job))}">${jobInside(line, job)}</button>`)
    + under(answerParts(line, first) + stepsHtml(line, job, later));
}

/** @param {Line} line @returns {(job: Job) => string} */
const jobHtml = line => job => {
  const first = job.marks.find(({ one }) => line.contents.places.has(one))?.one;
  if (job.own && first) return promptJobHtml(line, job, first);
  // The agent whose chat this is has the chat's prompts under it: it's open until it's closed.
  const key = `${SIDE_ITEM.timeline}:${job.id}`, open = !!line.open?.has(key) !== !!first;
  const steps = open ? stepsHtml(line, job, marksShown(job, mark => mark.again || mark.one.kind !== NEWS.again)) : '';
  return `<button class="beside-row tl-job${goneClass(job)}" ${SHOW_ALL}="${escapeHtml(key)}" aria-expanded="${open}" title="${escapeHtml(hintOf(line, job))}">${jobInside(line, job)}</button>${under(steps)}`;
};

/** @param {Line} line @param {Job[]} jobs */
function jobsHtml(line, jobs) {
  const newest = newestJobs(jobs);
  return limitedHtml(SIDE_ITEM.timeline, newest, jobHtml(line), { all: line.all, most: mostWith(newest, MAX_ROWS, job => hasReading(line, job)) });
}

// ---- A line from start to stop ----

/** The lines: as many beside each other at most, how far apart, where the first is, how tall a row is, and half a stop's width. */
const LANES = Object.freeze({ most: 4, step: 8, first: 4, height: 26, cap: 3 });

/** @typedef {{ job: Job, one: News, after: string | null, before: string | null, first: boolean, last: boolean }} Event before: what its terminal did until then; first, last: of its job */

/** Every event that shows, newest first. @param {Line} line @param {Job[]} jobs @returns {Event[]} */
const eventsOf = (line, jobs) => jobs.flatMap(job => {
  const marks = marksShown(job, ({ one, again }) => again || (one.kind !== NEWS.again && (job.own || one.kind !== NEWS.prompt || line.contents.places.has(one))));
  return marks.map(({ one, after }, i) => ({ job, one, after, before: marks[i - 1]?.after ?? null, first: i === 0, last: i === marks.length - 1 }));
}).reverse().sort((a, b) => b.one.at - a.one.at);

/**
 * What draws the lines beside each row, asked from the first down: what a terminal did after its event is above the row's middle, what before, under it.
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
  const svg = (/** @type {string} */ lines) => `<svg class="tl-lines" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${lines}</svg>`;
  /** What goes on past the rows between an event and the one before it. @param {number} i */
  const between = i => svg(drawn.filter(l => l.from <= i && i < l.to).map(({ id, x }) => path(x, 0, height, doing.get(id) ?? null)).join(''));
  const at = (/** @type {Event} */ e, /** @type {number} */ i) => {
    const above = doing.get(e.job.id) ?? null;
    doing.set(e.job.id, e.before);
    const lines = drawn.filter(l => l.from <= i && i <= l.to).map(({ id, x }) => {
      if (id !== e.job.id) return path(x, 0, height, doing.get(id) ?? null);
      const goesOn = e.last && e.job.to === null, stop = `M${x - cap} ${middle + 0.5}h${cap * 2}`;
      return (e.last && !goesOn ? '' : path(x, 0, middle, e.last ? above : e.after)) + (e.first ? '' : path(x, middle, height, e.before))
        + ((e.first && e.job.known) || (e.last && !goesOn) ? `<path class="cap" d="${stop}"/>` : '') + (e.first && !e.job.known ? path(x, middle, height, 'lost') : '');
    }).join('');
    return svg(lines);
  };
  return { at, between };
}

/** @param {Line} line @param {Job[]} jobs */
function linesHtml(line, jobs) {
  const events = eventsOf(line, jobs), lines = linesOf(events), named = new Set();
  return limitedHtml(SIDE_ITEM.timeline, events.map((e, i) => ({ e, i })), ({ e, i }) => {
    const { job, one, last } = e, prompt = job.own && one.kind === NEWS.prompt;
    // An agent's name is on its newest row, a prompt is its own.
    const isName = prompt || (!job.own && !named.has(job)), own = promptOf(line, one), name = own?.name ?? (prompt ? promptWords(one) : isName ? nameOfJob(line, job) : wordsOf(line, job, one));
    const end = line.with(PART.times) ? timeHtml(line, one) : last ? `<small>${escapeHtml(tookOf(line, job))}</small>` : '';
    const agent = named.has(job) ? '' : goneHtml(job) + agentHtml(line, job);
    named.add(job);
    const row = `<button class="beside-row tl-event${isName || own ? ' named' : ''}${goneClass(job)}${readingClass(line, one)}" ${goes(line, one)} title="${escapeHtml(`${wordsOf(line, job, one)}\n${hintOf(line, job)}`)}">${lines.at(e, i)}${activityIcon(activityOf(job, one.kind))}${nameHtml(name)}${agent}${end}</button>`;
    const parts = isReading(line, one) && !line.contents.folded ? line.contents.parts : [];
    return withFold(line, one, row) + (parts.length ? `<div class="tl-between">${parts.map((part, n) => partRow(part, n, lines.between(i))).join('')}</div>` : '');
  }, { all: line.all, most: mostWith(events, ROWS_SHOWN[FORM.lines], ({ one }) => isReading(line, one)) });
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
  return `<button class="tl-block ${job.stands}${goneClass(job)}${job.known && job.ended ? '' : ' lost'}${job.marks.some(m => m.one.at >= from && m.one.at <= to && isReading(line, m.one)) ? ` ${READING}` : ''}" ${goes(line, one)} title="${escapeHtml(hintOf(line, job))}" style="${place({ ...span, height: span.height - 2 })};left:${column * width}%;width:calc(${width}% - 2px)">`
    + `${waited}${activityIcon(activityOf(job, job.stands))}${nameHtml(nameOfJob(line, job))}${goneHtml(job)}${agentHtml(line, job)}<small>${escapeHtml(tookOf(line, job))}</small></button>`;
}

/** @param {Line} line @param {Job[]} jobs */
function scaleHtml(line, jobs) {
  const newest = newestJobs(jobs), most = mostWith(newest, ROWS_SHOWN[FORM.scale], job => hasReading(line, job)), more = newest.length > most + 1, shown = more && !line.all ? newest.slice(0, most) : newest;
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
  const { tab, ws, form, off = [], folded, all, open, prompts, at, parts } = c, had = drawn.get(tab);
  if (form === FORM.marks) return marksHtml(tab, prompts, at);
  const key = JSON.stringify([changes, ws.id, ws.remote, form, off, folded, all, [...(open ?? [])], at, prompts.map(({ line, at: place }) => [line.key, place]), parts.map(({ name }) => name)]);
  if (had?.key === key) return had.html;
  const html = timeLineHtml(c);
  drawn.set(tab, { key, html });
  return html;
}

/** @param {import('./focussiderows.js').SideContext} c */
function timeLineHtml({ tab, ws, form, off = [], folded, all, open, prompts, at, parts }) {
  // Another computer keeps the news of its own terminals: only the chat's prompts are known here.
  const family = ws.remote ? null : familyInFront(tabsOf(ws), tab.id), chat = family?.tab ?? tab, contents = !off.includes(PART.contents);
  const { news, places, untimed } = withPrompts(family ? newsOf(family.tab, family.children) : [], tab, contents ? prompts : []);
  const jobs = jobsOf(news, chat.id, doingOf);
  for (const job of jobs) if (untimed.has(job.marks[0].one)) job.known = false;
  /** @type {Line} */
  const line = { ws, chat, now: Date.now(), with: part => !off.includes(part), all, open, contents: { tab, prompts, places, untimed, at: contents ? at : -1, parts, folded: !!folded?.includes(PART.contents) } };
  return jobs.length ? `<div class="tl${line.with(PART.colours) ? ' coloured' : ''}">${DRAWN[form](line, jobs)}</div>` : '';
}
