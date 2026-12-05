// @ts-check
// The permission dialog's parts as HTML (js/compactpreview.js): its head (Claude Code's warning first when it has
// one), the command as written or read out as steps (js/asksteps.js), any other prompt as its lines, and the choices
// stacked with their keys. Pure: a prompt in, HTML out.

import { escapeHtml, ICONS } from './ui.js';
import { highlightLines, languageOf } from './highlight.js';
import { commandSteps, STEP_AFTER, PART } from './asksteps.js';
import { SETTING_VALUES } from './constants.js';

const { askView } = SETTING_VALUES;
const SECONDS_PER_MINUTE = 60;
/** The two digits of a countdown's seconds. */
const SECONDS_DIGITS = 2;
/** What a step's "after" says before its note. */
/** @type {Readonly<Record<string, string>>} */
const AFTER_WORDS = Object.freeze({ [STEP_AFTER.worked]: 'only if the step before worked', [STEP_AFTER.failed]: 'only if the step before failed' });
/** A choice that refuses: Claude Code's and Codex's start "No". */
const REFUSES = /^No\b/i;

/**
 * Seconds as m:ss.
 * @param {number} seconds
 */
export const clockText = seconds => `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(SECONDS_DIGITS, '0')}`;

/**
 * The countdown chip: the time left before the agent blocks the request by itself; empty without one.
 * @param {number | null} blockIn
 */
const timerHtml = blockIn => (blockIn === null ? ''
  : `<span class="ask-timer" title="Claude Code blocks this request by itself when it runs out">${ICONS.clock}<span data-left>${clockText(blockIn)}</span></span>`);

const closeHtml = '<button class="ask-close" data-cancel title="Close (Esc)">' + ICONS.close + '</button>';

/**
 * The dialog's head: Claude Code's warning as a head of its own above it when it has one, then who asks what, the
 * Command / Steps switch for a command, the countdown and Close.
 * @param {import('./askprompt.js').AskPrompt} ask
 * @param {string} name the agent's short name
 */
export function headHtml(ask, name) {
  const warned = !!ask.warning;
  const warning = warned ? `<div class="ask-warning">${ICONS.warning}<div class="ask-title"><h3>Read this command before you allow it</h3>`
    + `<p>${escapeHtml(ask.warning)}</p></div>${timerHtml(ask.blockIn)}${closeHtml}</div>` : '';
  const command = ask.command !== null;
  const title = command ? `${escapeHtml(name)} wants to run a command` : `${escapeHtml(name)} asks`;
  const under = command ? ask.description || ask.heading : '';
  const views = command ? `<span class="seg ask-views">${[[askView.command, 'Command'], [askView.steps, 'Steps']]
    .map(([view, label]) => `<button data-view="${view}">${label}</button>`).join('')}</span>` : '';
  return `${warning}<div class="ask-head">${command ? ICONS.terminal : ''}<div class="ask-title"><h3>${title}</h3>`
    + `${under ? `<p>${escapeHtml(under)}</p>` : ''}</div>${views}${warned ? '' : `${timerHtml(ask.blockIn)}${closeHtml}`}</div>`;
}

/**
 * What the prompt is about: the command in both views (the switch shows one), or the prompt's lines.
 * @param {import('./askprompt.js').AskPrompt} ask
 */
export function bodyHtml(ask) {
  const notes = ask.notes.map(note => `<p class="ask-note">${escapeHtml(note)}</p>`).join('');
  if (ask.command === null && !ask.lines.length) return notes;
  if (ask.command === null) return `${notes}<div class="cv-preview-text ask-code">${linesHtml(ask.lines.map(escapeHtml))}</div>`;
  const code = `<div class="cv-preview-text ask-code">${linesHtml(highlightLines(ask.command, ask.language).lines)}</div>`;
  const steps = commandSteps(ask.command, ask.language ?? undefined);
  const stepsView = steps ? stepsHtml(steps) : `<p class="ask-note">Can't split this command into steps.</p>${code}`;
  return `${notes}<div data-shows="${askView.command}">${code}</div><div data-shows="${askView.steps}">${stepsView}</div>`;
}

/**
 * Lines, each wrapped on its own with its later rows indented under its start.
 * @param {string[]} html the lines as HTML
 */
const linesHtml = html => html.map(line => `<span class="ask-line">${line || ' '}</span>`).join('');

/**
 * The steps, numbered; a file written shows under its step on a click, steps on another computer under theirs.
 * @param {import('./asksteps.js').Step[]} steps
 * @returns {string}
 */
function stepsHtml(steps) {
  return `<ol class="ask-steps">${steps.map((step, i) => {
    const note = [AFTER_WORDS[step.after] ?? '', step.note].filter(Boolean).join('; ');
    const file = step.says.find(part => part.kind === PART.file);
    const body = step.body === null ? ''
      : `<details><summary>${file ? 'Show the file' : 'Show the input'}</summary><div class="ask-code">${linesHtml(highlightLines(step.body, languageOf(file?.value)).lines)}</div></details>`;
    return `<li${step.deletes ? ' class="deletes"' : ''}><span class="ask-n">${i + 1}</span><div><div class="ask-says">${step.says.map(partHtml).join(' ')}</div>`
      + `${note ? `<div class="ask-sub">${escapeHtml(note)}</div>` : ''}${body}${step.nested ? stepsHtml(step.nested) : ''}</div></li>`;
  }).join('')}</ol>`;
}

/**
 * A part of what a step says.
 * @param {import('./asksteps.js').StepPart} part
 */
function partHtml(part) {
  const words = escapeHtml(part.value);
  if (part.kind === PART.code) return `<code>${words}</code>`;
  if (part.kind === PART.host) return `<span class="ask-chip">${ICONS.monitor}${words}</span>`;
  if (part.kind === PART.file) return `<span class="ask-chip">${ICONS.note}${words}</span>`;
  return words;
}

/**
 * The choice Enter picks: with Claude Code's warning the one that refuses, else the first.
 * @param {import('./askprompt.js').AskPrompt} ask
 * @param {import('./compactcard.js').MenuChoice[]} choices
 */
export function defaultChoice(ask, choices) {
  const refuses = ask.warning ? choices.find(c => REFUSES.test(c.label)) : undefined;
  return (refuses ?? choices[0])?.key ?? '';
}

/**
 * The question and its choices, stacked, each with its key; the default lit.
 * @param {string} question
 * @param {import('./compactcard.js').MenuChoice[]} choices
 * @param {string} picked the default choice's key
 */
export function choicesHtml(question, choices, picked) {
  const buttons = choices.map(c => `<button class="btn cv-choice${c.key === picked ? ' primary' : ''}" data-choice="${c.key}"${c.key === picked ? ' autofocus' : ''}>`
    + `<span class="ask-label">${escapeHtml(c.label)}${c.detail ? `<small>${escapeHtml(c.detail)}</small>` : ''}</span><kbd>${c.key}</kbd></button>`).join('');
  return `${question ? `<div class="ask-question">${escapeHtml(question)}</div>` : ''}<div class="ask-choices" data-no-enter>${buttons}</div>`;
}
