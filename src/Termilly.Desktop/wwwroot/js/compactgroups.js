// @ts-check
// How the Chat view groups the steps it shows (js/compactlines.js draws them, Settings › Appearance › Agents picks how):
// the steps between the agent's words as one sentence, a row per kind of step for each prompt, or a count per kind in
// one row. Which lines show stays compactshown.js's. An open group's steps are lines of the feed themselves and a closed
// one's aren't drawn, so a new step touches its group's row and no other line. Pure: drawn lines in, HTML out.

import { COMPACT_KIND, COMPACT_VERB, SETTING_VALUES } from './constants.js';
import { escapeHtml, ICONS } from './ui.js';
import { toggleAttrs, isOpen, TOGGLE } from './compactsteps.js';
import { turnChanges, countsHtml, isUnfinished } from './compactchanges.js';

/** @typedef {import('./compactsteps.js').CompactLine} CompactLine */
/** @typedef {import('./compactsteps.js').How} How */
/** @typedef {import('./compactchapters.js').Drawn} Drawn */
/** @typedef {import('./feedparts.js').Part} Part */
/** A kind of step: its icon, what it does to files if it's about them (the same one twice is one), and its part of a sentence. */
/** @typedef {{ icon: string, does?: string, says: (count: number, steps: CompactLine[]) => string }} Kind */

const { stepGroups, agentStyle } = SETTING_VALUES;

/** The view's class while its steps are in groups (css/stepgroups.css). */
export const GROUPED_CLASS = 'grouped';
/** A group's row whose steps aren't drawn, and the attribute that says which group a step is in. */
export const CLOSED_GROUP = '.cv-group [aria-expanded="false"]';
export const IN_GROUP = 'data-in';
/** More names than this in a kind's row are out of sight. */
const MAX_NAMES = 12;

/** @param {string} path */
const px = path => `<svg viewBox="0 0 16 16"><path d="${path}"/></svg>`;
/** @param {number} count @param {string} thing */
const some = (count, thing) => `${count} ${thing}${count === 1 ? '' : 's'}`;
/** @param {number} count */
const times = count => (count === 1 ? 'once' : `${count} times`);

/** An MCP step's server, by its text ("termilly: list_tasks"), with a capital as the name it is. @param {CompactLine} line */
const serverOf = line => line.text.split(':')[0].replace(/^./, first => first.toUpperCase());
/** @param {number} _count @param {CompactLine[]} steps */
function serversUsed(_count, steps) {
  const servers = [...new Set(steps.map(serverOf))];
  return `used ${servers.length === 1 ? servers[0] : some(servers.length, 'MCP server')}`;
}

/** The kinds of step, in the order they're listed. @type {Readonly<Record<string, Kind>>} */
const KINDS = Object.freeze({
  read: { icon: ICONS.file, does: 'read', says: n => `read ${some(n, 'file')}` },
  search: { icon: ICONS.search, says: n => `searched ${times(n)}` },
  edit: { icon: px('M2.5 13.5v-3l8-8 3 3-8 8zM8.5 4.5l3 3'), does: 'change', says: n => `changed ${some(n, 'file')}` },
  run: { icon: px('M2.5 4.5l3.5 3.5-3.5 3.5M8 12.5h5.5'), says: n => `ran ${some(n, 'command')}` },
  web: { icon: '<svg viewBox="0 0 16 16"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M3 8.5h11M8.5 3c-3 2.5-3 8.5 0 11M8.5 3c3 2.5 3 8.5 0 11"/></svg>', says: n => `used the web ${times(n)}` },
  agent: { icon: ICONS.agents, says: n => `started ${some(n, 'agent')}` },
  plan: { icon: ICONS.todo, says: () => 'updated its plan' },
  mcp: { icon: ICONS.puzzle, says: serversUsed },
  tool: { icon: ICONS.action, says: n => `used ${some(n, 'tool')}` },
});
const ANY_TOOL = 'tool';
/** A verb not here is another tool. @type {Readonly<Record<string, string>>} */
const VERB_KIND = Object.freeze({
  [COMPACT_VERB.read]: 'read', [COMPACT_VERB.search]: 'search', [COMPACT_VERB.list]: 'search', [COMPACT_VERB.edit]: 'edit', [COMPACT_VERB.write]: 'edit',
  [COMPACT_VERB.run]: 'run', [COMPACT_VERB.test]: 'run', [COMPACT_VERB.web]: 'web', [COMPACT_VERB.agent]: 'agent', [COMPACT_VERB.plan]: 'plan', [COMPACT_VERB.mcp]: 'mcp',
});
/** @param {CompactLine} line */
const kindOf = line => VERB_KIND[line.verb ?? ''] ?? ANY_TOOL;
/** A step's icon. @param {CompactLine} line */
export const stepIcon = line => KINDS[kindOf(line)].icon;

/**
 * Whether the steps are drawn in groups. The chapters style folds the steps between the words itself, so there that
 * choice is its chapters.
 * @param {How} how
 */
export const isGrouped = how => !!how.groups && !(how.style === agentStyle.chapters && how.groups === stepGroups.between);

// ---- What a group says ----

/** @param {CompactLine} step */
const isFailed = step => step.failed;

/**
 * The steps a kind's count and names are of: a file that only failed wasn't read or changed, and is there when none was.
 * @param {string} kind
 * @param {CompactLine[]} steps of that kind
 */
function countedOf(kind, steps) {
  const worked = KINDS[kind].does ? steps.filter(step => !step.failed) : steps;
  return worked.length ? worked : steps;
}

/**
 * How many steps of a kind there are, or the files they read or changed.
 * @param {string} kind
 * @param {CompactLine[]} steps of that kind
 */
function countOf(kind, steps) {
  return KINDS[kind].does ? new Set(countedOf(kind, steps).map(step => step.text)).size : steps.length;
}

/** @param {string} kind @param {CompactLine[]} steps of that kind */
function says(kind, steps) {
  const { does, says: said } = KINDS[kind], count = countOf(kind, steps);
  return does && steps.every(isFailed) ? `tried to ${does} ${some(count, 'file')}` : said(count, steps);
}
/** @param {string} text */
const capital = text => text[0].toUpperCase() + text.slice(1);

/** Steps by kind, in the order the kinds first came up. @param {CompactLine[]} steps @returns {Map<string, CompactLine[]>} */
function byKind(steps) {
  /** @type {Map<string, CompactLine[]>} */
  const kinds = new Map();
  for (const step of steps) {
    const of = kinds.get(kindOf(step));
    if (of) of.push(step);
    else kinds.set(kindOf(step), [step]);
  }
  return kinds;
}

/**
 * What steps came to, in a sentence: "Read 3 files and searched once".
 * @param {CompactLine[]} steps
 */
export function sentence(steps) {
  const parts = [...byKind(steps)].map(([kind, of]) => says(kind, of));
  return capital(parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]);
}

/** What came of steps: how many failed, and the lines they changed. @param {CompactLine[]} steps */
function endHtml(steps) {
  const failed = steps.filter(isFailed).length;
  return [failed ? `<span class="cv-failed">${failed} failed</span>` : '', countsHtml(turnChanges(steps))].filter(Boolean).join('<span class="cv-sep">·</span>');
}

/** What steps of a kind worked on, each once: a file by its name. @param {string} kind @param {CompactLine[]} steps */
function namesOf(kind, steps) {
  const names = [...new Set(countedOf(kind, steps).map(s => (KINDS[kind].does ? s.text.split(/[\\/]/).at(-1) ?? '' : s.text)))];
  return names.slice(0, MAX_NAMES).join(', ');
}

// ---- The groups as parts of the feed ----

/** A group's key, by its first step's (or its turn's first line and its kind). @param {string} key */
export const groupKey = key => `${TOGGLE.group}:${key}`;
/** Between a count's turn and its kind, in its key. */
const COUNT = ':count:';
/** A count's key, apart from its kind's row: several rows may be open, and one count. @param {string} turn @param {string} kind */
const countKey = (turn, kind) => `${turn}${COUNT}${kind}`;

/**
 * Keeps what the user opened or closed in the feed. Of a turn's counts one is open at a time, also when the other isn't
 * drawn now (the Custom view leaves its kind out).
 * @param {Map<string, boolean>} toggled by data-toggle's value
 * @param {string} what
 * @param {boolean} open
 */
export function setToggle(toggled, what, open) {
  const at = what.lastIndexOf(COUNT);
  if (at >= 0) for (const other of toggled.keys()) if (other.startsWith(what.slice(0, at + COUNT.length))) toggled.set(other, false);
  toggled.set(what, open);
}
/** @param {Drawn} drawn @returns {Part} */
const plainPart = drawn => ({ key: drawn.line.key, html: drawn.html });
/** @param {string} key the group's @returns {(drawn: Drawn) => Part} */
const partIn = key => drawn => ({ key: drawn.line.key, html: `<div class="cv-in" ${IN_GROUP}="${escapeHtml(groupKey(key))}">${drawn.html}</div>` });

/** @param {How} how @param {string} key */
const isGroupOpen = (how, key) => !!how.openAll || isOpen(how, TOGGLE.group, key, false);

/**
 * A group's row, and its steps while it's open.
 * @param {{ key: string, head: string, end: string, steps: Drawn[], how: How, title: string }} group
 * @returns {Part[]}
 */
function foldParts({ key, head, end, steps, how, title }) {
  const open = isGroupOpen(how, key);
  const row = `<div class="cv-group"><button class="cv-group-row"${toggleAttrs(TOGGLE.group, key, open)} title="${escapeHtml(title)}">${ICONS.rowChevron}${head}<span class="cv-detail">${end}</span></button></div>`;
  return [{ key: groupKey(key), html: row }, ...(open ? steps.map(partIn(key)) : [])];
}

/** @param {Drawn} drawn */
const isTool = ({ line }) => line.kind === COMPACT_KIND.tool;
/** @param {Drawn} drawn */
const isStep = drawn => isTool(drawn) || drawn.line.kind === COMPACT_KIND.thinking;
/** A step without a result: it's in no group, and stands on its own. @param {Drawn} drawn */
const isApart = drawn => isTool(drawn) && isUnfinished(drawn.line);
/** @param {Drawn[]} drawn */
const linesOf = drawn => drawn.filter(isTool).map(d => d.line);

/**
 * Steps in a row. One without a result shows on its own under them, as does the thinking the agent is at; one step alone needs no
 * group. The row keeps its key while steps end and new ones come, so it stays open.
 * @param {Drawn[]} run
 * @param {How} how
 * @param {boolean} last whether they're the last lines of their turn
 * @returns {Part[]}
 */
function runParts(run, how, last) {
  const lastTool = run.findLastIndex(isTool);
  /** @param {Drawn} drawn @param {number} i */
  const isNow = (drawn, i) => (isTool(drawn) ? isApart(drawn) : !!how.live && last && i > lastTool);
  const over = run.filter((drawn, i) => !isNow(drawn, i));
  const steps = linesOf(over);
  if (steps.length <= 1) return run.map(plainPart);
  const says = sentence(steps);
  const { key } = /** @type {Drawn} */ (run.find(isTool)).line;
  return [...foldParts({ key, head: `<span class="cv-group-says">${escapeHtml(says)}</span>`, end: endHtml(steps), steps: over, how, title: says }),
    ...run.filter(isNow).map(plainPart)];
}

/** The steps between the words in groups; the words stay. @param {Drawn[]} turn @param {How} how @returns {Part[]} */
function betweenParts(turn, how) {
  /** @type {Part[]} */
  const parts = [];
  /** @type {Drawn[]} */
  let run = [];
  for (const drawn of turn) {
    if (isStep(drawn)) run.push(drawn);
    else {
      if (run.length) parts.push(...runParts(run, how, false));
      run = [];
      parts.push(plainPart(drawn));
    }
  }
  if (run.length) parts.push(...runParts(run, how, true));
  return parts;
}

/** A row per kind, with what its steps worked on. @param {Drawn[]} steps @param {string} turn its key @param {How} how @returns {Part[]} */
function kindParts(steps, turn, how) {
  const kinds = byKind(linesOf(steps));
  return Object.keys(KINDS).filter(kind => kinds.has(kind)).flatMap(kind => {
    const lines = kinds.get(kind) ?? [];
    const text = capital(says(kind, lines));
    const names = namesOf(kind, lines);
    return foldParts({
      key: `${turn}:${kind}`, steps: steps.filter(s => kindOf(s.line) === kind), how, title: `${text}: ${names}`,
      head: `<span class="cv-group-kind">${KINDS[kind].icon}${escapeHtml(text)}</span><span class="cv-group-says">${escapeHtml(names)}</span>`,
      end: endHtml(lines),
    });
  });
}

/** A count per kind in one row, and the steps of the one clicked under it. @param {Drawn[]} steps @param {string} turn its key @param {How} how @returns {Part[]} */
function countParts(steps, turn, how) {
  const kinds = byKind(linesOf(steps));
  const listed = Object.keys(KINDS).filter(kind => kinds.has(kind));
  const chips = listed.map(kind => {
    const lines = kinds.get(kind) ?? [], key = countKey(turn, kind), end = endHtml(lines);
    return `<button class="cv-chip"${toggleAttrs(TOGGLE.group, key, isGroupOpen(how, key))} title="${escapeHtml(capital(says(kind, lines)))}">${KINDS[kind].icon}${countOf(kind, lines)}${end && ` ${end}`}</button>`;
  });
  const row = { key: groupKey(turn), html: `<div class="cv-group cv-chips">${chips.join('')}</div>` };
  const open = listed.filter(kind => isGroupOpen(how, countKey(turn, kind))).flatMap(kind => steps.filter(s => kindOf(s.line) === kind).map(partIn(countKey(turn, kind))));
  return [...(chips.length ? [row] : []), ...open];
}

/**
 * A turn's lines with its steps in groups. By kind, a turn's steps stand together where its last one was: after what
 * the agent said on the way, and before its answer, with those without a result under them.
 * @param {Drawn[]} turn
 * @param {How} how
 * @returns {Part[]}
 */
export function groupParts(turn, how) {
  if (how.groups === stepGroups.between) return betweenParts(turn, how);
  const last = turn.findLastIndex(isTool);
  if (last < 0) return turn.map(plainPart);
  const { key } = turn[0].line;
  const steps = turn.filter(drawn => isTool(drawn) && !isApart(drawn));
  return [
    ...turn.slice(0, last).filter(d => !isTool(d)).map(plainPart),
    ...(how.groups === stepGroups.kinds ? kindParts(steps, key, how) : countParts(steps, key, how)),
    ...turn.filter(isApart).map(plainPart),
    ...turn.slice(last + 1).map(plainPart),
  ];
}
