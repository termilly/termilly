// @ts-check
// Implement's window, drawn (js/implementwindow.js runs it): the setup on the left, the run plan and the limits on the right,
// how it runs along the bottom. Each control says what it does (data-im, one of DO) and which part of the draft it's for
// (data-at).

import { escapeHtml, badgeHtml, ICONS } from './ui.js';
import { agentKind } from './agentkinds.js';
import { TEAM_ICON } from './teamicon.js';
import { ALLOW, FINISH, ROUNDS } from './todoplan.js';
import { AT_ONCE, LIMITS, LIMIT_NAMES, SPLIT, START, atOnceOf, isSplit } from './implementsetup.js';
import {
  AS_CHOICES, FOCUS_CHOICES, PASS_CHOICES, RUN_CHOICES, WHEN_CHOICES, STAGE_ICON, allowChoices, countWords, eachOf, eachWords, finishChoices, hasTree, labelIn,
  longName, partsAreItems, splitChoices, stagesOf, startChoices, startLabel,
} from './implementwords.js';

/** @typedef {import('./implementwords.js').Draft} Draft */
/** @typedef {import('./implementwords.js').Names} Names */
/** @typedef {import('./implementsetup.js').AgentPick} AgentPick */
/** @typedef {import('./implementsetup.js').LimitName} LimitName */
/**
 * What the drawing needs besides the draft.
 * @typedef {object} Look
 * @property {Names} names
 * @property {string} presetName the preset shown, and whether it was changed since
 * @property {readonly string[]} efforts what the agent's model takes; none when it has only its own
 * @property {(effort: string) => string} effortName
 * @property {boolean} resets whether it's known when the limit resets
 * @property {boolean} teams whether there's a team to pick
 * @property {{ agent: string, name: string }[]} members the picked team's
 * @property {boolean} splits whether the picked team, or the single agent, can split the work
 * @property {boolean} reviews whether there's an agent that can review
 * @property {readonly LimitName[]} limits those that can be set
 * @property {boolean} starting a start is under way
 * @property {string} error why it didn't start
 */

/** What a control does. */
export const DO = Object.freeze({
  menu: 'menu', pick: 'pick', own: 'own', base: 'base', preset: 'preset', notes: 'notes', solo: 'solo', team: 'team', flip: 'flip', step: 'step', cut: 'cut',
  addPart: 'addPart', addReviewer: 'addReviewer', addLimit: 'addLimit', dropLimit: 'dropLimit', start: 'start',
});
/** Which of the draft's text fields an input is (data-text); a subtask's has its number after it. */
export const TEXT = Object.freeze({ branch: 'branch', check: 'check', part: 'part' });
/** What of the setup a control is on (data-at): a list's row has its number after it. */
export const AT = Object.freeze({ tree: 'tree', approval: 'approval', atOnce: 'atOnce', rounds: 'rounds', limits: 'limits', items: 'items', parts: 'parts', reviewers: 'reviewers' });
/** The menus of the window (data-at), besides those named after a part of the setup. */
export const MENU = Object.freeze({ agent: 'agent', model: 'model', effort: 'effort', group: 'group', split: 'split', as: 'as', focus: 'focus', pass: 'pass', when: 'when', finish: 'finish', run: 'run', allow: 'allow', start: 'start' });

/** @param {string} d */
const glyph = d => `<svg viewBox="0 0 16 16">${d}</svg>`;
/** The window's own icons, on the pixel grid at 16px. */
const GLYPH = Object.freeze({
  solo: glyph('<circle cx="8.5" cy="5" r="2.5"/><path d="M3.5 13.5c0-2.5 2-4 5-4s5 1.5 5 4"/>'),
  prompt: glyph('<path d="M3 4l4 4-4 4M8.5 12.5h5"/>'),
  code: glyph('<path d="M5 5L2 8l3 3M11 5l3 3-3 3M9 3.5l-2 9"/>'),
  split: glyph('<path d="M2.5 8.5h4M6.5 8.5v-4h6M6.5 8.5v4h6M10.5 2.5l2 2-2 2M10.5 10.5l2 2-2 2"/>'),
  eye: glyph('<path d="M1.5 8c1.5-3 4-4.5 6.5-4.5S13 5 14.5 8C13 11 10.5 12.5 8 12.5S3 11 1.5 8z"/><circle cx="8" cy="8" r="2"/>'),
  note: glyph('<path d="M2.5 2.5h11v11h-11zM5.5 6.5h5M5.5 9.5h3"/>'),
  minus: glyph('<path d="M4 8.5h9"/>'),
  tick: glyph('<path d="M3.5 8.5l3 3 6-7"/>'),
  todo: glyph('<path d="M2.5 2.5h11v11h-11zM5.5 8l2 2 3.5-4"/>'),
  branch: glyph('<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5.5" r="1.5"/><path d="M4.5 5v6M11.5 7c0 2.5-2.5 2.5-4.5 2.5-1.5 0-2.5.5-2.5 1.5"/>'),
});
/** A run plan stage's icon. @type {Readonly<Record<string, string>>} */
const STAGE_GLYPH = Object.freeze({
  [STAGE_ICON.wait]: ICONS.clock, [STAGE_ICON.branch]: GLYPH.branch, [STAGE_ICON.split]: GLYPH.split, [STAGE_ICON.work]: GLYPH.code, [STAGE_ICON.team]: TEAM_ICON,
  [STAGE_ICON.check]: GLYPH.tick, [STAGE_ICON.review]: GLYPH.eye,
});
/** @type {Readonly<Record<string, string>>} */
const ALLOW_ICON = Object.freeze({ [ALLOW.ask]: ICONS.shieldAsk, [ALLOW.edits]: ICONS.shieldEdit, [ALLOW.all]: ICONS.shieldAlert });

/** @param {Draft} draft */
const sourceIcon = ({ source }) => (source.issues ? ICONS.issue : GLYPH.todo);
/** @param {string} kind */
const agentIcon = kind => badgeHtml({ icon: agentKind(kind).icon });

/**
 * A field that opens a menu.
 * @param {string} does @param {string} at
 * @param {string} words markup
 * @param {{ icon?: string, className?: string, label?: string }} [look]
 */
const field = (does, at, words, { icon = '', className = '', label = '' } = {}) =>
  `<button type="button" class="field dropdown ${className}" data-im="${does}" data-at="${at}" data-no-enter${label ? ` aria-label="${label}"` : ''}>${icon ? `<span class="dropdown-icon">${icon}</span>` : ''}<span class="dropdown-label">${words}</span><span class="dropdown-chevron">${ICONS.chevronDown}</span></button>`;
/** @param {string} at @param {import('./implementwords.js').Choices} choices @param {string} value @param {Parameters<typeof field>[3]} [look] */
const choice = (at, choices, value, look) => field(DO.menu, at, escapeHtml(labelIn(choices, value)), look);
/** @param {string} caption @param {string} control */
const captioned = (caption, control) => `<div><span class="im-cap">${caption}</span>${control}</div>`;
/** @param {string} at @param {boolean} on @param {string} label */
const toggle = (at, on, label) => `<button type="button" class="im-toggle" role="switch" aria-checked="${on}" data-im="${DO.flip}" data-at="${at}" data-no-enter><span class="switch"><span></span></span>${label}</button>`;
/** @param {string} does @param {string} at @param {string} title @param {string} icon @param {boolean} [off] */
const iconButton = (does, at, title, icon, off = false) => `<button type="button" class="im-icon" data-im="${does}" data-at="${at}" data-no-enter title="${title}" aria-label="${title}"${off ? ' disabled' : ''}>${icon}</button>`;
/** @param {string} does @param {string} label */
const addLink = (does, label) => `<button type="button" class="im-link" data-im="${does}" data-at="" data-no-enter>${ICONS.plus}${label}</button>`;
/** @param {string} name @param {string} value @param {string} label @param {string} [placeholder] @param {string} [className] */
const input = (name, value, label, placeholder = '', className = 'im-mono') =>
  `<input class="field ${className}" data-text="${name}" value="${escapeHtml(value)}" placeholder="${placeholder}" spellcheck="false" autocomplete="off" aria-label="${label}">`;

/**
 * Less and more around a number.
 * @param {string} at @param {number} value @param {{ min: number, max: number, step?: number }} range @param {string} label @param {(value: number) => string} [show]
 */
function stepper(at, value, { min, max, step = 1 }, label, show = String) {
  const button = (/** @type {number} */ by, /** @type {string} */ title, /** @type {string} */ icon) =>
    `<button type="button" data-im="${DO.step}" data-at="${at}" data-by="${by}" data-no-enter title="${title}" aria-label="${title}: ${label}"${(by < 0 ? value <= min : value >= max) ? ' disabled' : ''}>${icon}</button>`;
  return `<span class="im-step">${button(-step, 'Less', GLYPH.minus)}<output>${show(value)}</output>${button(step, 'More', ICONS.plus)}</span>`;
}

/** An agent's own field, for a subtask, an issue or a reviewer. @param {AgentPick} pick @param {Names} names */
const agentWords = (pick, names) => `${escapeHtml(longName(pick, names))}`;

/** The issues or tasks picked. @param {Draft} draft @param {Look} look */
function itemsHtml(draft, { names }) {
  const { source, setup, items } = draft;
  if (!source.many) return '';
  const each = eachOf(draft);
  const own = each || partsAreItems(draft);
  const icon = sourceIcon(draft);
  const name = (/** @type {{ title: string, number?: number }} */ item) => `<span class="im-name">${icon}${item.number ? `<em>#${item.number}</em>` : ''}<span title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</span></span>`;
  const rows = items.map((item, i) => `<div class="im-item${own ? '' : ' plain'}">${name(item)}${own ? field(DO.own, String(i), item.by ? escapeHtml(names.model(item.by) || names.agent(item.by.agent)) : '<em>Same agent</em>', { icon: item.by ? agentIcon(item.by.agent) : '', className: 'small', label: 'Agent' }) : ''}${iconButton(DO.cut, `${AT.items}.${i}`, 'Leave it out', ICONS.closeTerminal, items.length === 1)}</div>`);
  const out = source.out.map(item => `<div class="im-item plain left">${name(item)}<small>${escapeHtml(item.why)}, left out</small></div>`);
  const order = hasTree(setup) ? 'They start in this order.' : 'In your current checkout they go one after another.';
  const together = source.git && !source.server;
  return `<section class="im-sec"><div class="im-row im-between"><h4>${source.issues ? 'Issues' : 'Tasks'} <span class="im-count">${items.length}</span></h4>${setup.team ? '<span class="im-hint">The team takes them all as one run</span>' : together ? choice(MENU.as, AS_CHOICES, setup.as, { className: 'small auto', label: 'How they’re done' }) : ''}</div>
    <div class="im-many">${rows.join('')}${out.join('')}</div>
    ${each ? `<div class="im-row im-between im-mt"><span class="im-hint">${order}</span>${hasTree(setup) && items.length > 1 ? `<span class="im-row im-hint">At once ${stepper(AT.atOnce, atOnceOf(setup, items.length), { min: AT_ONCE.min, max: Math.min(AT_ONCE.max, items.length) }, 'at once')}</span>` : ''}</div>` : ''}</section>`;
}

/** The user's own subtasks. @param {Draft} draft @param {Look} look */
function partsHtml({ setup, source, parts }, { names }) {
  if (setup.split !== SPLIT.mine || source.many) return '';
  const rows = parts.map((part, i) => `<div class="im-part"><span>${i + 1}</span>${input(`${TEXT.part}.${i}`, part.title, `Subtask ${i + 1}`, 'Name it', '')}${setup.team ? '<span class="field im-plain">The lead picks</span>' : field(DO.pick, `${AT.parts}.${i}`, agentWords(part.by, names), { icon: agentIcon(part.by.agent), label: 'Agent' })}${iconButton(DO.cut, `${AT.parts}.${i}`, `Remove subtask ${i + 1}`, ICONS.closeTerminal)}</div>`);
  return `${rows.join('')}<div class="im-mt">${addLink(DO.addPart, 'Add subtask')}</div>`;
}

/** @param {Draft} draft @param {Look} look */
function splitHtml(draft, look) {
  const { setup, source } = draft;
  if (!source.git || source.server || !look.splits) return '';
  const planned = setup.split === SPLIT.auto || (!!setup.team && isSplit(setup));
  const atOnce = isSplit(setup) && !setup.team && !eachOf(draft);
  return `<div class="im-row im-between im-mt"><span class="im-row">${GLYPH.split}Task breakdown</span>${choice(MENU.split, splitChoices(draft), setup.split, { className: 'auto', label: 'Task breakdown' })}</div>
    ${partsHtml(draft, look)}
    ${planned || atOnce ? `<div class="im-row im-between im-mt">${planned ? toggle(AT.approval, setup.approval, 'Approve the plan before coding') : '<span></span>'}${atOnce ? `<span class="im-row im-hint">At once ${stepper(AT.atOnce, setup.atOnce, AT_ONCE, 'at once')}</span>` : ''}</div>` : ''}`;
}

/** Who does it. @param {Draft} draft @param {Look} look */
function agentHtml(draft, look) {
  const { setup, source } = draft;
  const { names, efforts, effortName } = look;
  const seg = source.git && !source.server ? `<div class="im-seg" role="group" aria-label="Who does it"><button type="button" class="${setup.team ? '' : 'on'}" aria-pressed="${!setup.team}" data-im="${DO.solo}" data-at="" data-no-enter>${GLYPH.solo}Single agent</button><button type="button" class="${setup.team ? 'on' : ''}" aria-pressed="${!!setup.team}" data-im="${DO.team}" data-at="" data-no-enter${look.teams ? '' : ' disabled title="Make a team in Settings first"'}>${TEAM_ICON}Agent team</button></div>` : '';
  const team = setup.team ? `<div class="im-mt">${field(DO.menu, MENU.group, escapeHtml(names.team(setup.team)), { icon: TEAM_ICON, label: 'Team' })}<div class="im-members">${look.members.map(m => `<span>${agentIcon(m.agent)}${escapeHtml(m.name)}</span>`).join('')}</div></div>` : '';
  const effort = efforts.length ? field(DO.menu, MENU.effort, escapeHtml(effortName(setup.by.effort)), { label: 'Effort' }) : '<span class="field im-plain">Its own</span>';
  return `<section class="im-sec">${seg}${team}
    <div class="im-grid">${captioned(setup.team ? 'Team lead' : 'Agent', field(DO.menu, MENU.agent, escapeHtml(names.agent(setup.by.agent)), { icon: agentIcon(setup.by.agent), label: 'Agent' }))}${captioned('Model', field(DO.menu, MENU.model, escapeHtml(names.model(setup.by) || 'Default'), { label: 'Model' }))}${captioned('Effort', effort)}</div>
    ${splitHtml(draft, look)}</section>`;
}

/** @param {Draft} draft @param {Look} look */
function reviewersHtml(draft, { names, reviews }) {
  const { setup, source } = draft;
  if (source.server || !reviews) return '';
  const { reviewers } = setup;
  const rows = reviewers.map((r, i) => `<div class="im-reviewer">${field(DO.pick, `${AT.reviewers}.${i}`, agentWords(r, names), { icon: agentIcon(r.agent), label: `Reviewer ${i + 1}` })}${choice(`${MENU.focus}.${i}`, FOCUS_CHOICES, r.focus ?? '', { label: 'What it looks at first' })}${iconButton(DO.cut, `${AT.reviewers}.${i}`, `Remove reviewer ${i + 1}`, ICONS.closeTerminal)}</div>`);
  const rules = [
    reviewers.length > 1 ? choice(MENU.pass, PASS_CHOICES, setup.oneIsEnough ? '1' : '', { className: 'small auto', label: 'Who must agree' }) : '',
    reviewers.length && isSplit(setup) ? choice(MENU.when, WHEN_CHOICES, setup.when, { className: 'small auto', label: 'When they review' }) : '',
  ].join('');
  return `<section class="im-sec"><div class="im-row im-between"><h4>Reviewers <span class="im-count">${reviewers.length}</span></h4>${addLink(DO.addReviewer, 'Add reviewer')}</div>
    ${rows.join('') || '<p class="im-hint im-mt">Skip automated review and send the changes directly to you.</p>'}${rules ? `<div class="im-row im-mt">${rules}</div>` : ''}</section>`;
}

/** Where the work goes and what becomes of it. @param {Draft} draft */
function workspaceHtml(draft) {
  const { source, setup, items, branch } = draft;
  if (source.server) return '';
  const tree = hasTree(setup) || partsAreItems(draft);
  const always = tree && !setup.tree;
  const name = eachOf(draft) ? `<span class="field im-plain im-like">One for each, like <span class="im-mono" title="${escapeHtml(items[0].branch)}">${escapeHtml(items[0].branch)}</span></span>` : input(TEXT.branch, branch, 'New branch');
  const branches = `<div class="im-grid two">${captioned('Base branch', field(DO.base, '', escapeHtml(setup.base || source.branch), { className: 'im-mono', label: 'Base branch' }))}${captioned('New branch', name)}</div>`;
  const side = setup.team || isSplit(setup) || always ? '<span class="im-hint">Each member gets its own worktree</span>' : toggle(AT.tree, setup.tree, 'New worktree');
  const place = tree ? branches : `<p class="im-hint im-mt">Changes go directly into your current checkout on <b>${escapeHtml(source.branch)}</b>.</p>`;
  const finish = finishChoices(draft);
  return `<section class="im-sec"><div class="im-row im-between"><h4>${GLYPH.branch}Workspace</h4>${source.git ? side : ''}</div>
    ${source.git ? place : '<p class="im-hint im-mt">This folder isn’t a git repository: the changes go directly into it.</p>'}
    <div class="im-grid two">${captioned('When it’s done', finish.length > 1 ? choice(MENU.finish, finish, setup.finish, { label: 'When it’s done' }) : `<span class="field im-plain">${labelIn(finish, FINISH.leave)}</span>`)}${captioned('Check before review', input(TEXT.check, setup.check, 'Check before review', 'No check, for example npm test'))}</div></section>`;
}

/** The run plan's inside. @param {Draft} draft @param {Names} names */
export function flowHtml(draft, names) {
  const each = eachWords(draft);
  const stages = stagesOf(draft, names);
  const stage = (/** @type {import('./implementwords.js').Stage} */ s) => `<li class="im-stage"><span class="im-node">${STAGE_GLYPH[s.icon]}</span><div><b>${escapeHtml(s.title)}</b><small>${escapeHtml(s.says)}</small></div></li>`;
  return `${each ? `<p class="im-hint">${each}</p>` : ''}<ol>${stages.map(stage).join('')}</ol>`;
}

/** How a limit's number shows. @type {Readonly<Partial<Record<LimitName, (value: number) => string>>>} */
const LIMIT_SHOWS = Object.freeze({ cost: value => `$${value}`, usage: value => `${value}%` });

/** @param {Draft} draft @param {Look} look */
function limitsHtml(draft, look) {
  const { setup, source, items } = draft;
  if (source.server) return '';
  const set = LIMIT_NAMES.filter(name => setup.limits[name]);
  const row = (/** @type {string} */ label, /** @type {string} */ control, /** @type {string} */ drop = '') => `<div class="im-limit"><span>${label}${drop}</span>${control}</div>`;
  const rows = [
    ...(setup.reviewers.length ? [row('Review rounds', stepper(AT.rounds, setup.rounds, ROUNDS, 'review rounds'))] : []),
    ...set.map(name => row(LIMITS[name].label, stepper(`${AT.limits}.${name}`, /** @type {number} */ (setup.limits[name]), LIMITS[name], LIMITS[name].label, LIMIT_SHOWS[name]), iconButton(DO.dropLimit, name, 'No limit on this', ICONS.closeTerminal))),
  ];
  const all = eachOf(draft) ? ` and all ${countWords(source, items.length)}` : '';
  const note = set.length ? `Limits are shared across all agents${all}. Pause when any runs out.` : rows.length ? '' : 'No limits.';
  return `<section class="im-sec"><div class="im-row im-between"><h4>Limits</h4>${look.limits.some(name => !setup.limits[name]) ? addLink(DO.addLimit, 'Add limit') : ''}</div>${rows.join('')}${note ? `<p class="im-hint im-mt">${note}</p>` : ''}</section>`;
}

/** @param {Draft} draft @param {Look} look */
function headHtml(draft, { presetName }) {
  const { source, items, note } = draft;
  const more = items.length > 1 ? ` and ${items.length - 1} more` : '';
  const { title } = items[0];
  return `<header class="im-head"><span class="im-mark">${GLYPH.prompt}</span><div class="im-grow"><div class="im-meta">Implement <span>/</span> ${sourceIcon(draft)} <span class="im-from">${escapeHtml(source.label)}</span> <span>·</span> ${escapeHtml(source.place)}</div><h3 title="${escapeHtml(title)}">${escapeHtml(title)}${more}</h3></div>
    ${field(DO.preset, '', escapeHtml(presetName), { className: 'auto', label: 'Preset' })}<button type="button" class="im-quiet" data-im="${DO.notes}" data-at="" data-no-enter>${GLYPH.note}${note ? 'Edit instructions' : 'Instructions'}</button><button type="button" class="im-icon" data-cancel data-no-enter title="Close" aria-label="Close">${ICONS.closeTerminal}</button></header>`;
}

/** @param {Draft} draft @param {Look} look */
function footHtml(draft, look) {
  const { setup, source } = draft;
  const run = source.server ? '' : choice(MENU.run, RUN_CHOICES, setup.run, { icon: ICONS.terminal, className: 'auto', label: 'Where it runs' });
  const start = startChoices(look.names, look.resets);
  return `<footer class="im-foot">${run}${choice(MENU.allow, allowChoices(setup), setup.allow, { icon: ALLOW_ICON[setup.allow], className: 'auto', label: 'What it may do' })}${choice(MENU.start, start, setup.start, { icon: ICONS.clock, className: 'auto', label: 'When it starts' })}
    <p class="im-error" role="alert">${escapeHtml(look.error)}</p><button type="button" class="btn" data-cancel data-no-enter>Cancel</button><button type="button" class="btn primary" data-im="${DO.start}" data-at=""${look.starting ? ' disabled' : ''}>${setup.start === START.now ? ICONS.play : ICONS.clock}${startLabel(draft)}</button></footer>`;
}

/**
 * The whole window.
 * @param {Draft} draft
 * @param {Look} look
 */
export const windowHtml = (draft, look) => `${headHtml(draft, look)}
  <div class="im-cols"><div class="im-main">${itemsHtml(draft, look)}${agentHtml(draft, look)}${reviewersHtml(draft, look)}${workspaceHtml(draft)}</div>
  <aside class="im-aside"><section class="im-sec"><h4>Run plan</h4><div class="im-flow">${flowHtml(draft, look.names)}</div></section>${limitsHtml(draft, look)}</aside></div>
  ${footHtml(draft, look)}`;
