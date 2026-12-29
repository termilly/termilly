// @ts-check
// What a snippet asks for before it runs, in the snippets list (js/snippetpick.js) instead of a dialog: its command
// opens under the list with a gap to type in for each value. A value Termilly filled in, or one that's in the command a
// second time, shows as text there. Tab goes to the next gap, Enter runs it. The other places that ask (Schedules,
// `snippet:` at a prompt, the Snippets window) keep the dialog (js/snippets.js).

import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { dropdowns } from './dialogs.js';
import { closeAnchoredIn } from './popups.js';
import { TODO } from './snippetknown.js';
import { taskChoices } from './snippettasks.js';
import { commandParts, lastValues, okLabelOf, ownValue, rememberValues, startValue, withTask } from './snippets.js';

/** @typedef {import('./snippets.js').Placeholder} Placeholder */
/** @typedef {import('./reposnippets.js').TaskInput} TaskInput */
/** @typedef {import('./snippetvalues.js').Known} Known */
/** @typedef {{ values: Record<string, string>, where: string }} Answer */
/** What a run needs, as askValues is given it. @typedef {{ snippet: SnippetSetting, asked: Placeholder[], options: string[][], inputs: TaskInput[], known: Known }} Needs */
/** One run from the list: its snippet, and what takes its answer once it asked. @typedef {{ id: string, settle: ((answer: Answer | null) => void) | null }} Run */

/** A gap (an input or a select), by its placeholder's name; and the text that shows the same value. */
const GAP = 'data-var';
const SAME = 'data-same';
const WHERE = 'data-where';
const OK = 'data-ok';
/** What a password typed in one gap shows as where it's in the command again. */
const DOT = '•';

/** @param {string} value @param {string} label how long its gap is: what's in it, or what it says while empty */
const gapLength = (value, label) => Math.max(value.length, label.length);

/** @param {string[][]} options @param {string} picked */
const optionsHtml = (options, picked) => options.map(([value, label]) => `<option value="${escapeHtml(value)}"${value === picked ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');

/**
 * The gap for a value: a text box as long as what's in it, or a task input's list.
 * @param {Placeholder} p
 * @param {string | undefined} remembered
 * @param {TaskInput | undefined} input
 */
function gapHtml(p, remembered, input) {
  const label = escapeHtml(input?.description || p.name), value = startValue(p, remembered, input);
  const name = `${GAP}="${escapeHtml(p.name)}" aria-label="${label}"`;
  if (input?.options?.length) return `<select class="field sp-gap-pick" ${name}>${optionsHtml(input.options.map(o => [o, o]), value)}</select>`;
  return `<input class="sp-gap" ${name} title="${label}" placeholder="${label}" type="${input?.password ? 'password' : 'text'}" value="${escapeHtml(value)}"`
    + ` style="--gap-length:${gapLength(value, input?.description || p.name)}" spellcheck="false" autocomplete="off">`;
}

/**
 * The command, with a gap at the first place of each value asked for.
 * @param {Needs} needs
 */
function commandHtml({ snippet, asked, inputs, known }) {
  const last = lastValues(snippet), gone = new Set();
  // The task's parts are all of the one task picked under the command.
  const inTask = known.tasks ?? [];
  return commandParts(snippet.command).map(part => {
    if (typeof part === 'string') return escapeHtml(part);
    const { name } = part;
    const isAsked = asked.some(p => p.name === name);
    if (isAsked && !inTask.includes(name) && !gone.has(name)) {
      gone.add(name);
      return gapHtml(part, ownValue(last, name), inputs.find(i => i.id === name));
    }
    return isAsked || Object.hasOwn(known.values, name) ? `<b ${SAME}="${escapeHtml(name)}"></b>` : escapeHtml(part.raw);
  }).join('');
}

/**
 * The list of open tasks a {{todo}} can be, or that there are none.
 * @param {string | undefined} last the id picked last time
 */
function taskHtml(last) {
  const choices = taskChoices();
  if (!choices.length) return '<span class="sp-ask-why">No open To do tasks to pick</span>';
  return `<select class="field" ${GAP}="${TODO}" aria-label="To do task">${optionsHtml(choices.map(c => [c.id, c.label]), last ?? '')}</select>`;
}

/**
 * The command to fill in, its name over it and the button that runs it under it.
 * @param {Needs} needs
 */
export function askHtml(needs) {
  const { snippet, asked, options, known } = needs;
  const tasks = known.tasks ?? [];
  const why = asked.filter(p => !tasks.includes(p.name) && known.why[p.name]).map(p => `<div class="sp-ask-why">${escapeHtml(`${p.name}: ${known.why[p.name]}`)}</div>`).join('');
  return `<h3>${escapeHtml(snippet.name)}</h3><div class="sp-ask-cmd">${commandHtml(needs)}</div>${why}
    <div class="sp-ask-foot"><span class="sp-ask-keys"><kbd>Tab</kbd> next <kbd>Esc</kbd> back</span>
      ${tasks.length ? taskHtml(ownValue(lastValues(snippet), TODO)) : ''}${options.length > 1 ? `<select class="field" ${WHERE} aria-label="Run in">${optionsHtml(options, options[0][0])}</select>` : ''}
      <button class="btn small primary" ${OK}>${escapeHtml(okLabelOf(snippet))}</button></div>`;
}

/**
 * The gaps' values as they are now.
 * @param {HTMLElement} strip
 */
const read = strip => Object.fromEntries(/** @type {HTMLInputElement[]} */ ([...strip.querySelectorAll(`[${GAP}]`)]).map(i => [i.getAttribute(GAP) ?? '', i.value]));

/**
 * Shows the values as they are now where they're text, and makes each gap as long as what's in it.
 * @param {HTMLElement} strip
 * @param {Needs} needs
 */
function showValues(strip, { inputs, known }) {
  const typed = read(strip);
  const values = { ...known.values, ...(known.tasks?.length ? withTask(typed) : typed) };
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (strip.querySelectorAll(`[${SAME}]`))) {
    const name = el.getAttribute(SAME) ?? '', value = ownValue(values, name) ?? '';
    el.textContent = inputs.find(i => i.id === name)?.password ? DOT.repeat(value.length) : value;
  }
  for (const gap of /** @type {NodeListOf<HTMLInputElement>} */ (strip.querySelectorAll('.sp-gap'))) gap.style.setProperty('--gap-length', String(gapLength(gap.value, gap.placeholder)));
}

/** The keyboard goes to the first gap, what's in it selected; with none, to the list to pick from, or the button. @param {HTMLElement} strip */
function focusFirst(strip) {
  const first = /** @type {HTMLInputElement} */ (strip.querySelector(':is(input, button)'));
  first.focus();
  if (first.matches('input')) first.select();
}

/**
 * How one run from the list asks. isNow: it's still the one the list waits for; leave: closes the list, the run going on.
 * @param {Run} run
 * @param {{ isNow: () => boolean, open: (needs: Needs) => Promise<Answer | null>, leave: () => void }} list
 * @returns {import('./snippets.js').Asker & { done: () => void }}
 */
const askerOf = (run, { isNow, open, leave }) => ({
  ask: (snippet, asked, options, inputs = [], _form = {}, known = { values: {}, why: {} }) => (isNow() ? open({ snippet, asked, options, inputs, known }) : Promise.resolve(null)),
  nothing: async () => {
    if (!isNow()) return false;
    leave();
    await new Promise(resolve => { setTimeout(() => resolve(undefined)); });
    return true;
  },
  // It neither asked nor ran (its agent is gone, say): the list has nothing more to wait for.
  done: () => { if (isNow() && !run.settle) leave(); },
});

/**
 * The gaps' own keys and clicks: Enter in one runs the snippet, as the button does.
 * @param {HTMLElement} strip
 * @param {{ typed: () => void, submit: () => void }} acts
 */
function wire(strip, { typed, submit }) {
  for (const type of ['input', 'change']) strip.addEventListener(type, typed);
  strip.addEventListener('click', e => { if (targetOf(e).closest(`[${OK}]`)) submit(); });
  strip.addEventListener('keydown', e => {
    // Enter on a button is its own click: Run, or a list to pick from.
    if (e.key !== 'Enter' || e.isComposing || targetOf(e).closest('button')) return;
    e.preventDefault();
    submit();
  });
}

/** What's filled in, and where it runs: where the only choice is, when none shows. @param {HTMLElement} strip @param {Needs} needs @returns {Answer} */
const answerIn = (strip, { options }) => ({
  values: read(strip),
  where: /** @type {HTMLSelectElement | null} */ (strip.querySelector(`[${WHERE}]`))?.value ?? options[0]?.[0] ?? '',
});

/** Empties the strip, and closes a dropdown still open from it. @param {HTMLElement} strip */
function clear(strip) {
  closeAnchoredIn(strip);
  strip.hidden = true;
  strip.innerHTML = '';
}

/** Fills in the strip and shows it. @param {HTMLElement} strip @param {Needs} needs */
function draw(strip, needs) {
  strip.innerHTML = askHtml(needs);
  strip.hidden = false;
  showValues(strip, needs);
  dropdowns(strip);
}

/**
 * The gaps under the snippets list, one run's at a time.
 * @param {HTMLElement} strip where they show, hidden until something is asked
 * @param {{ close: () => void, changed: (asking: boolean) => void }} list close: closes the list; changed: the gaps came or went
 */
export function gapsIn(strip, { close, changed }) {
  /** The run the list waits for, and what it asks once it does. @type {{ run: Run | null, needs: Needs | null }} */
  const now = { run: null, needs: null };
  /** Ends asking, with nothing or with the answer. @param {Answer | null} answer */
  function end(answer) {
    const settle = now.run?.settle, shown = !!now.needs;
    Object.assign(now, { run: null, needs: null });
    clear(strip);
    if (shown) changed(false);
    // Closed first, so the terminal has the keyboard back before anything is typed in it.
    if (answer) close();
    if (settle) setTimeout(() => settle(answer));
  }
  wire(strip, {
    typed: () => { if (now.needs) showValues(strip, now.needs); },
    submit: () => {
      if (!now.needs) return;
      const answer = answerIn(strip, now.needs);
      rememberValues(now.needs.snippet, answer.values, now.needs.inputs);
      end(answer);
    },
  });
  return {
    /** The snippet being filled in, by its id. */
    asking: () => (now.needs && now.run ? now.run.id : null),
    /** The run is given up. */
    drop: () => end(null),
    /** How a snippet picked now asks; another one picked before it is given up. done: its run ended. @param {SnippetSetting} snippet */
    askerFor(snippet) {
      end(null);
      const run = now.run = /** @type {Run} */ ({ id: snippet.id, settle: null });
      return askerOf(run, {
        isNow: () => now.run === run,
        open: needs => {
          now.needs = needs;
          draw(strip, needs);
          changed(true);
          focusFirst(strip);
          return new Promise(resolve => { run.settle = resolve; });
        },
        leave: () => {
          now.run = null;
          close();
        },
      });
    },
  };
}
