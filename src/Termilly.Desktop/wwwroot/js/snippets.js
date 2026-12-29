// @ts-check
// Snippets: saved commands with {{placeholders}}, run in one terminal, the broadcast's terminals or every terminal
// with a tag. They're this computer's (Settings), or a repository's: kept in its .termilly/snippets.yml so the team
// shares them in git (or kept out of git, only for this user), or listed in its .termilly.yml (reposnippets.js).
// Placeholders are asked for in a small form that remembers the last values; `{{namespace=default}}` has a default.
// Production terminals ask first (environments.js).

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, emit, persist, runningAgent, GROUPS, EVENTS } from './store.js';
import { modal } from './dialogs.js';
import { escapeHtml } from './ui.js';
import { focusedTab } from './panes.js';
import { isBroadcasting, inputTargets } from './broadcast.js';
import { confirmProduction } from './environments.js';
import { updateSettings } from './preferences.js';
import { find } from './dom.js';
import { showToast } from './toasts.js';
import {
  SOURCE, REPO_FILE, LAYOUT_FILE, repoAt, repoOfTab, repoSnippets, loadRepo, saveRepo, folderOfTab,
} from './reposnippets.js';
import { isPrompt, fillsKnown, kindFields, kindOf, SNIPPET_KIND } from './snippetkinds.js';
import { isTodo, knownIn, TODO } from './snippetknown.js';
import { knownValues, valuesOfTask } from './snippetvalues.js';
import { putPrompt, boxShows } from './agentbox.js';
import { findTask } from './todo.js';
import { taskChoices } from './snippettasks.js';

/** @typedef {import('./reposnippets.js').ListedSnippet} Snippet */
/** @typedef {import('./reposnippets.js').Repo} Repo */
/** @typedef {import('./reposnippets.js').TaskInput} TaskInput */
/** @typedef {{ name: string, def: string }} Placeholder */

const PLACEHOLDER = /\{\{\s*([A-Za-z_][\w.-]*)\s*(?:=([^}]*))?\}\}/g;

/** Where a snippet comes from: this computer, the repository's file, its .termilly.yml, or its tasks.json. */
export const SNIPPET_SCOPE = SOURCE;
/** Where a snippet is saved, in the editors: 'global', or this prefix and a repository's folder. */
export const IN_REPO = 'repo:';
/** Where the run form can send a snippet: the focused terminal, the broadcast, or "tag:" and a tag's name. */
const TARGET = Object.freeze({ focused: 'focused', broadcast: 'broadcast', tagPrefix: 'tag:' });
/** The editors' fields, by their name attribute (a saved snippet's properties, where it's kept, and git). */
export const SNIPPET_FIELD = Object.freeze({
  name: 'name', command: 'command', description: 'description', enter: 'enter', where: 'where', onlyMe: 'onlyMe', kind: 'kind', fill: 'fill',
});
/** A snippet saved without a name is named after this many words of its command. */
export const NAME_WORDS = 3;
/** The button that runs a snippet (one that doesn't press Enter says "Type it"). */
export const RUN_LABEL = 'Run';
const TYPE_LABEL = 'Type it';
/** A prompt's button: it goes in the agent's input (and is sent at once when it says so). */
export const PROMPT_LABEL = 'Put in the agent’s input';
export const SEND_LABEL = 'Send';
/** Why a prompt didn't go anywhere. */
const NO_AGENT = 'A prompt goes to an agent: the focused terminal runs none.';
/** A prompt's "Press Enter after it". */
export const SEND_NOW_LABEL = 'Send right away';
/** How placeholders are written, under the editors' text. */
export const VALUES_HINT = 'Write <code>{{name}}</code> for a value to ask for when it’s used, <code>{{name=default}}</code> with a default. Don’t put secrets in a snippet.';
/** The editors' examples, and how tall their text box is. */
export const COMMAND_EXAMPLE = 'kubectl logs -f {{pod}} -n {{namespace=default}}';
export const PROMPT_EXAMPLE = 'Review the changes on {{branch}} against {{base=develop}}. List what you find, most serious first.';
const COMMAND_ROWS = 3;
export const PROMPT_ROWS = 8;
/** What "Keep it in" calls this computer's snippets. */
export const THIS_COMPUTER = 'This computer';

/**
 * A snippet's placeholders in order, each once: [{ name, def }].
 * @param {string} command
 */
export function placeholders(command) {
  /** @type {Map<string, Placeholder>} */
  const seen = new Map();
  for (const m of String(command).matchAll(PLACEHOLDER)) if (!seen.has(m[1])) seen.set(m[1], { name: m[1], def: m[2] ?? '' });
  return [...seen.values()];
}

/**
 * A command cut at its placeholders: plain text, and each placeholder as it's written (raw), every time it's there.
 * @param {string} command
 * @returns {(string | Placeholder & { raw: string })[]}
 */
export function commandParts(command) {
  /** @type {(string | Placeholder & { raw: string })[]} */
  const parts = [];
  let end = 0;
  for (const m of command.matchAll(PLACEHOLDER)) {
    parts.push(command.slice(end, m.index), { name: m[1], def: m[2] ?? '', raw: m[0] });
    end = m.index + m[0].length;
  }
  return [...parts, command.slice(end)].filter(part => part !== '');
}

/**
 * The command with its placeholders filled in (a missing value falls back to the default).
 * @param {string} command
 * @param {Record<string, string> | null | undefined} values
 */
export const fill = (command, values) =>
  String(command).replace(PLACEHOLDER, (_, name, def) => (hasValue(values, name) ? values[name] : def) ?? '');

/**
 * Whether values has one of its own for a placeholder: a name such as constructor isn't one an object brings along.
 * @param {Record<string, string> | null | undefined} values
 * @param {string} name
 * @returns {values is Record<string, string>}
 */
const hasValue = (values, name) => !!values && Object.hasOwn(values, name);

/**
 * A placeholder's own value in values; undefined when it has none.
 * @param {Record<string, string> | null | undefined} values
 * @param {string} name
 */
export const ownValue = (values, name) => (hasValue(values, name) ? values[name] : undefined);

/**
 * The placeholders that have neither a value nor a default, by name.
 * @param {string} command
 * @param {Record<string, string> | null | undefined} values
 */
export const missingValues = (command, values) => placeholders(command).filter(p => !p.def && !hasValue(values, p.name)).map(p => p.name);

/**
 * The placeholders without a value of their own, defaults or not: a schedule runs with nobody there to check what a
 * default would make of it.
 * @param {string} command
 * @param {Record<string, string> | null | undefined} values
 */
export const unfilled = (command, values) => placeholders(command).filter(p => !ownValue(values, p.name)?.trim()).map(p => p.name);

/**
 * The values that say something: an empty field is no value, so its default (or nothing) counts.
 * @param {Record<string, string>} values
 */
export const filled = values => Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));

/**
 * How the run form asks for a schedule (js/scheduleswindow.js): from the schedule's own values, with its own button,
 * and only once each placeholder has one typed in (a default doesn't count, nor is it filled in).
 * @typedef {{ given?: Record<string, string>, ok?: string, required?: boolean }} ValuesForm
 */

/** This computer's snippets, as the lists show them. */
export const globalSnippets = () => /** @type {Snippet[]} */ ((state.settings.commands.snippets ?? []).map(s => ({ ...s, scope: SOURCE.global })));

/**
 * The repository a terminal or workspace works in (the focused terminal's when neither is given).
 * @param {Tab | Workspace | undefined} [where]
 */
export const repoHere = where => (!where ? repoOfTab(focusedTab()) : 'wsId' in where ? repoOfTab(where) : repoAt(where.cwd));

/**
 * Every snippet that applies here: the repository's (its file's, then its .termilly.yml's), then this computer's.
 * @param {Tab | Workspace | undefined} [where] a terminal or a workspace; the focused terminal when not given
 */
export const allSnippets = where => [...repoSnippets(repoHere(where)), ...globalSnippets()];

/**
 * @param {string} name
 * @param {Tab | Workspace | undefined} [where]
 */
export const findSnippet = (name, where) => allSnippets(where).find(s => s.name.toLowerCase() === String(name).toLowerCase());

/** Where a snippet can go, for the run form: the focused terminal, the broadcast, or a tag. */
function targetOptions() {
  const tags = state.tags.filter(t => [...state.tabs.values()].some(x => x.tags.includes(t.name)));
  return [
    [TARGET.focused, 'This terminal'],
    ...(isBroadcasting() ? [[TARGET.broadcast, 'The broadcast’s terminals']] : []),
    ...tags.map(t => [`${TARGET.tagPrefix}${t.name}`, `Every terminal tagged ${t.name}`]),
  ];
}

/**
 * @param {string} where
 * @param {Tab | null} [tab]
 */
function targetsFor(where, tab = focusedTab()) {
  if (where === TARGET.broadcast && tab) return inputTargets(tab);
  if (where?.startsWith(TARGET.tagPrefix)) return [...state.tabs.values()].filter(t => t.tags.includes(where.slice(TARGET.tagPrefix.length)));
  return tab ? [tab] : [];
}

/**
 * Types a snippet into its targets (with Enter if the snippet says so). Production terminals ask first; returns
 * the terminals it went to, or null when nothing was sent.
 * @param {SnippetSetting} snippet
 * @param {Record<string, string>} values
 * @param {Tab[]} targets
 * @param {(tab: Tab) => void} [beforeSend] called for each terminal just before its text goes in
 */
export async function sendSnippet(snippet, values, targets, beforeSend) {
  const text = fill(snippet.command, values);
  const live = targets.filter(t => !t.exited);
  if (!live.length) return null;
  if (!(await confirmProduction(live, 'Run the snippet', text))) return null;
  // Each line ends with Enter, as typed: a bare \n is Ctrl+Enter to PSReadLine, which opens a line above, so the
  // lines would run in reverse.
  const data = `${text.replace(/\r?\n/g, '\r')}${snippet.enter === false ? '' : '\r'}`;
  for (const tab of live) {
    beforeSend?.(tab);
    send(PAGE.input, { id: tab.id, data });
  }
  return live;
}

/** Whether an agent there takes a prompt: one running in it, or a paired computer's while its Chat view shows. @param {Tab} tab */
const takesPrompts = tab => !!runningAgent(tab) || boxShows(tab);

/**
 * Puts a prompt in an agent's input, sent at once with `sendNow` (a production terminal asks first, as a command
 * does). Returns the terminal, or null when it went nowhere: the terminal closed, or its agent is gone (in the shell
 * left, its lines would run as commands).
 * @param {string} text
 * @param {Tab} tab
 * @param {boolean} sendNow
 * @param {(tab: Tab) => void} [beforeSend]
 */
async function sendPrompt(text, tab, sendNow, beforeSend) {
  if (tab.exited || !takesPrompts(tab)) return null;
  if (sendNow && !(await confirmProduction([tab], 'Send the prompt', text))) return null;
  beforeSend?.(tab);
  putPrompt(tab, text, sendNow);
  return [tab];
}

/**
 * Notes that a snippet or task was run now, for the list's order (the most recent first).
 * @param {string} id
 */
export function markUsed(id) {
  updateSettings(GROUPS.data, { snippetUsed: { ...(state.settings.data.snippetUsed ?? {}), [id]: Date.now() } });
}

/**
 * Where a run asks for what it needs: the dialog, or the snippets list it was picked in (js/snippetgaps.js). nothing: it
 * has nothing to ask and goes on; false when the user gave it up meanwhile.
 * @typedef {{ ask: typeof askValues, nothing: () => Promise<boolean> }} Asker
 */
/** @type {Asker} */
export const DIALOG_ASKER = Object.freeze({ ask: askValues, nothing: () => Promise.resolve(true) });

/**
 * Runs a snippet from the UI: asks for its placeholders and where it goes (when there's a choice), then sends.
 * `enter: false` types it without pressing Enter. Returns the terminals it went to, or null when it was cancelled.
 * @param {SnippetSetting} snippet
 * @param {{ tab?: Tab | null, where?: string, enter?: boolean, asker?: Asker }} [options]
 */
export async function runSnippet(snippet, { tab = focusedTab(), where, enter, asker = DIALOG_ASKER } = {}) {
  if (enter === false) snippet = { ...snippet, enter: false };
  const prompt = isPrompt(snippet);
  const all = placeholders(snippet.command);
  // A prompt is for an agent: in a shell it would run as commands.
  if (prompt && !(tab && takesPrompts(tab))) {
    showToast({ text: NO_AGENT });
    return null;
  }
  const kind = { fills: fillsKnown(snippet), prompt };
  const known = await knownValues(all, kind, tab);
  // In the Chat view the task is picked in the box, at the caret (compactinput.js): {{todo}} stays for it.
  // Not on a paired computer's terminal, whose box offers none of this one's tasks: the form asks.
  const inBox = prompt && !!tab && !tab.virtual && boxShows(tab);
  const tasksToPick = knownIn(all.map(p => p.name), kind).filter(n => isTodo(n) && !Object.hasOwn(known.values, n));
  const leftForBox = inBox ? Object.fromEntries(tasksToPick.map(n => [n, `{{${n}}}`])) : {};
  const names = all.filter(p => !Object.hasOwn(known.values, p.name) && !Object.hasOwn(leftForBox, p.name));
  // A prompt goes to the one agent it was asked for in; a command can go to the broadcast or a tag too.
  const options = prompt ? [] : targetOptions();
  /** @type {Record<string, string>} */
  let values = { ...leftForBox, ...known.values };
  if (names.length || (!where && options.length > 1)) {
    const tasks = knownIn(names.map(p => p.name), kind).filter(isTodo);
    const answer = await asker.ask(snippet, names, options, [], {}, { ...known, tasks });
    if (!answer) return null;
    values = { ...values, ...(tasks.length ? withTask(answer.values) : answer.values) };
    where = answer.where;
  } else if (!(await asker.nothing())) return null;
  markUsed(snippet.id);
  if (prompt) {
    // With a task still to pick in the box, it waits for it instead of going as it is.
    const sent = tab ? await sendPrompt(fill(snippet.command, values), tab, snippet.enter !== false && !Object.keys(leftForBox).length) : null;
    if (!sent && !(tab && takesPrompts(tab))) showToast({ text: NO_AGENT }); // its agent ended while the form was open
    return sent;
  }
  const sent = await sendSnippet(snippet, values, targetsFor(where ?? TARGET.focused, tab));
  if (sent?.length === 1) sent[0].view?.term.focus();
  return sent;
}

/**
 * The run form's values with the task picked for {{todo}} (its id) turned into the task's values, its parts too.
 * @param {Record<string, string>} values
 */
export function withTask(values) {
  const found = Object.hasOwn(values, TODO) ? findTask(values[TODO]) : null;
  return found ? { ...values, ...valuesOfTask(found.task) } : values;
}

/**
 * Runs a snippet in one terminal (`snippet:name` at its prompt, snippetprompt.js), asking for its placeholders first.
 * @param {SnippetSetting} snippet
 * @param {Tab} tab
 */
export const runSnippetIn = (snippet, tab) => runSnippet(snippet, { tab, where: TARGET.focused });

/**
 * Where a snippet comes from, as the lists say it.
 * @param {Snippet} snippet
 */
export function scopeLabel(snippet) {
  if (snippet.scope === SOURCE.global) return 'this computer';
  if (snippet.scope === SOURCE.task) return 'VS Code task';
  if (snippet.scope === SOURCE.shared) return LAYOUT_FILE;
  return snippet.root?.split(/[\\/]/).filter(Boolean).pop() ?? 'this repo';
}

/**
 * What a field starts with: the last value, else its default.
 * @param {Placeholder} p
 * @param {string | undefined} remembered
 * @param {TaskInput | undefined} input
 * @param {boolean} [defaults]
 */
export const startValue = (p, remembered, input, defaults = true) => remembered ?? (defaults ? input?.default ?? p.def : '');

/**
 * A field of the run form: a placeholder's value, or a task input's (a list to pick from, a password, what it asks).
 * A value Termilly knows but couldn't read says why beside its name.
 * @param {Placeholder} p
 * @param {string | undefined} remembered
 * @param {TaskInput | undefined} input
 * @param {boolean} first
 * @param {boolean} [defaults] filled in with the default when there's no value (a schedule's aren't)
 * @param {string} [why]
 * @param {boolean} [tasks] {{todo}} stands for the task's parts: offered as the open tasks
 */
function valueField(p, remembered, input, first, defaults = true, why = '', tasks = false) {
  if (p.name === TODO && tasks) return taskField(remembered, first, why);
  const label = `${escapeHtml(input?.description || p.name)}${why ? ` <span class="snippet-why">${escapeHtml(why)}</span>` : ''}`;
  const value = startValue(p, remembered, input, defaults);
  if (input?.options?.length) {
    return `<label class="dialog-field">${label}<select class="field" data-var="${escapeHtml(p.name)}">${input.options
      .map(o => `<option${o === value ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select></label>`;
  }
  return `<label class="dialog-field">${label}
    <input class="field" data-var="${escapeHtml(p.name)}" type="${input?.password ? 'password' : 'text'}" value="${escapeHtml(value)}" spellcheck="false" ${first ? 'autofocus' : ''}></label>`;
}

/**
 * The run form's field for {{todo}} and its parts: the open tasks to pick from, the last one picked first.
 * @param {string | undefined} remembered the id picked last time
 * @param {boolean} first
 * @param {string} why
 */
function taskField(remembered, first, why) {
  const choices = taskChoices();
  if (!choices.length) return `<p class="dialog-sub">No open To do tasks to pick for <code>{{${TODO}}}</code>.</p>`;
  return `<label class="dialog-field">To do task${why ? ` <span class="snippet-why">${escapeHtml(why)}</span>` : ''}<select class="field" data-var="${TODO}" ${first ? 'autofocus' : ''}>${choices
    .map(c => `<option value="${escapeHtml(c.id)}"${c.id === remembered ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}</select></label>`;
}

/**
 * The placeholders the run form asks for: the task's parts it fills ({{todo.text}}, {{todo.id}}) as the one task they're
 * all of, asked once. Any other is a field as before: a snippet that doesn't fill, a schedule's, a VS Code input.
 * @param {Placeholder[]} names
 * @param {string[]} tasks
 */
const formNames = (names, tasks) => {
  const rest = names.filter(p => !tasks.includes(p.name));
  return rest.length === names.length ? names : [...rest, { name: TODO, def: '' }];
};

/** What a prompt's run form says on its button: it's put in the agent's input, or sent. */
const promptOk = (/** @type {SnippetSetting} */ s) => (s.enter === false ? PROMPT_LABEL : SEND_LABEL);

/** What the button that runs a snippet says. @param {SnippetSetting} snippet */
export const okLabelOf = snippet => (isPrompt(snippet) ? promptOk(snippet) : snippet.enter === false ? TYPE_LABEL : RUN_LABEL);

/** The values a snippet was last run with. @param {SnippetSetting} snippet @returns {Record<string, string>} */
export const lastValues = snippet => state.settings.data.snippetValues?.[snippet.id] ?? {};

/**
 * Keeps a run's values for next time, a password never.
 * @param {SnippetSetting} snippet
 * @param {Record<string, string>} values
 * @param {TaskInput[]} inputs
 */
export function rememberValues(snippet, values, inputs) {
  const kept = Object.fromEntries(Object.entries(values).filter(([name]) => !inputs.find(i => i.id === name)?.password));
  updateSettings(GROUPS.data, { snippetValues: { ...(state.settings.data.snippetValues ?? {}), [snippet.id]: kept } });
}

/**
 * The run form: a field per placeholder (last values remembered, a password never) and where it goes.
 * @param {SnippetSetting} snippet
 * @param {Placeholder[]} asked
 * @param {string[][]} options
 * @param {TaskInput[]} [inputs] a task's inputs, by their id
 * @param {ValuesForm} [form] how a schedule asks instead of a run
 * @param {import('./snippetvalues.js').Known} [known] the values Termilly filled in, and why it couldn't fill others
 * @returns {Promise<{ values: Record<string, string>, where: string } | null>}
 */
export function askValues(snippet, asked, options, inputs = [], { given, ok, required = false } = {}, known = { values: {}, why: {} }) {
  const names = formNames(asked, known.tasks ?? []);
  /** @type {Record<string, string>} */
  const remembered = given ?? lastValues(snippet);
  const inputOf = (/** @type {string} */ name) => inputs.find(i => i.id === name);
  const okLabel = ok ?? okLabelOf(snippet);
  return modal('snippet-run', `
    <h3>${escapeHtml(snippet.name)}</h3>
    <pre class="snippet-preview" data-preview></pre>
    ${names.map((p, i) => valueField(p, ownValue(remembered, p.name), inputOf(p.name), i === 0, !required, known.why[p.name], !!known.tasks?.length)).join('')}
    ${options.length > 1 ? `<label class="dialog-field">Run in
      <select class="field" data-where>${options.map(([v, l]) => `<option value="${escapeHtml(v)}">${escapeHtml(l)}</option>`).join('')}</select></label>` : ''}
    <div class="dialog-actions">
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn primary" data-ok ${names.length ? '' : 'autofocus'}>${escapeHtml(okLabel)}</button>
    </div>`, (dialog, close) => {
    const read = () => Object.fromEntries(/** @type {HTMLInputElement[]} */ ([...dialog.querySelectorAll('[data-var]')])
      .map(i => [/** @type {string} */ (i.dataset.var), i.value]));
    const okButton = /** @type {HTMLButtonElement} */ (find(dialog, '[data-ok]'));
    const blocked = () => required && unfilled(snippet.command, read()).length > 0;
    const preview = () => {
      find(dialog, '[data-preview]').textContent = fill(snippet.command, { ...known.values, ...(known.tasks?.length ? withTask(read()) : read()) });
      okButton.disabled = blocked();
    };
    dialog.addEventListener('input', preview);
    dialog.addEventListener('change', preview);
    preview();
    const submit = () => {
      if (blocked()) return;
      const values = read();
      // A schedule keeps its own values; a run remembers them for next time.
      if (!given) rememberValues(snippet, values, inputs);
      close({ values, where: /** @type {HTMLSelectElement | null} */ (dialog.querySelector('[data-where]'))?.value ?? TARGET.focused });
    };
    return { submit };
  });
}

// ---- Making and editing ----

const newSnippetId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Where a snippet can be kept: the repository the focused terminal is in (when it's in one), and this computer.
 * @param {Repo | null} repo
 * @returns {string[][]}
 */
export const whereOptions = repo => [
  ...(repo ? [[`${IN_REPO}${repo.root}`, `This repo (${repo.name}), ${REPO_FILE}`]] : []),
  [SOURCE.global, `${THIS_COMPUTER}, in every folder`],
];

/**
 * Where a snippet is kept now, as "Keep it in" says it.
 * @param {Snippet} s
 */
export const whereOf = s => (s.scope === SOURCE.repo && s.root ? `${IN_REPO}${s.root}` : SOURCE.global);

/**
 * "Keep it in" and "Only for me", for both editors.
 * @param {string} where
 * @param {Repo | null} repo
 */
export function whereHtml(where, repo) {
  return `<label class="dialog-field">Keep it in
      <select class="field" name="${SNIPPET_FIELD.where}">${whereOptions(repo).map(([v, l]) => `<option value="${escapeHtml(v)}"${v === where ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></label>
    ${repo ? `<label class="note-pin" data-only-me><input type="checkbox" name="${SNIPPET_FIELD.onlyMe}" ${repo.onlyMe ? 'checked' : ''}> Only for me (keep ${REPO_FILE} out of git)</label>` : ''}`;
}

/**
 * The editor for a new snippet ("Save as snippet", a search with no match): name, command (or prompt), description,
 * Enter, and where it's kept (this repository first, when the focused terminal is in one).
 * @param {{ command?: string, where?: Tab, kind?: string }} [options] where: the terminal it came from; the focused one
 *   when not given. kind: a prompt's editor says Prompt and Send right away.
 */
export function editSnippet({ command = '', where, kind = SNIPPET_KIND.command } = {}) {
  const repo = repoHere(where);
  const prompt = kind === SNIPPET_KIND.prompt;
  return modal('snippet-edit', `
    <h3>${prompt ? 'New prompt' : 'New snippet'}</h3>
    <input type="hidden" name="${SNIPPET_FIELD.kind}" value="${escapeHtml(kind)}"><input type="checkbox" name="${SNIPPET_FIELD.fill}" ${prompt ? 'checked' : ''} hidden>
    <label class="dialog-field">Name<input class="field" name="name" placeholder="${prompt ? 'Review my changes' : 'Tail pod logs'}" autofocus></label>
    <label class="dialog-field">${prompt ? 'Prompt' : 'Command'}<textarea class="field snippet-command" name="command" rows="${prompt ? PROMPT_ROWS : COMMAND_ROWS}" spellcheck="false" placeholder="${prompt ? PROMPT_EXAMPLE : COMMAND_EXAMPLE}">${escapeHtml(command)}</textarea></label>
    <p class="dialog-sub">${VALUES_HINT}</p>
    <label class="dialog-field">Description<input class="field" name="description" placeholder="optional"></label>
    ${whereHtml(repo ? `${IN_REPO}${repo.root}` : SOURCE.global, repo)}
    <label class="note-pin"><input type="checkbox" name="enter" ${prompt ? '' : 'checked'}> ${prompt ? SEND_NOW_LABEL : 'Press Enter after it'}</label>
    <div class="dialog-actions">
      <span class="spacer"></span>
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn primary" data-ok>Save</button>
    </div>`, (dialog, close) => {
    const field = (/** @type {string} */ name) => /** @type {HTMLInputElement} */ (dialog.querySelector(`[name="${name}"]`));
    const onlyMe = dialog.querySelector('[data-only-me]');
    const showOnlyMe = () => onlyMe?.toggleAttribute('hidden', !field(SNIPPET_FIELD.where).value.startsWith(IN_REPO));
    dialog.addEventListener('change', showOnlyMe);
    showOnlyMe();
    const save = () => {
      const next = readEditor(field, newSnippetId());
      if (!next) return;
      saveSnippet(next.id, next, field(SNIPPET_FIELD.where).value, { onlyMe: field(SNIPPET_FIELD.onlyMe)?.checked });
      close(true);
    };
    return { submit: save };
  });
}

/**
 * The fill a snippet keeps: only when its text uses a value Termilly knows and the box says other than its kind does
 * by itself (a prompt fills, a command asks), so a file gets no fill line it doesn't need.
 * @param {string} command
 * @param {boolean} prompt
 * @param {boolean | undefined} checked "Fill in what Termilly knows"
 */
function fillToKeep(command, prompt, checked) {
  const uses = knownIn(placeholders(command).map(p => p.name), { fills: true, prompt }).length > 0;
  return uses && checked !== undefined && checked !== prompt ? checked : null;
}

/**
 * A snippet from an editor's fields (null without a command); the name falls back to the command's first words, and a
 * description left empty isn't kept.
 * @param {(name: string) => HTMLInputElement} field
 * @param {string} id
 * @returns {SnippetSetting | null}
 */
export function readEditor(field, id) {
  const command = field(SNIPPET_FIELD.command).value.trim();
  if (!command) return null;
  const kind = field(SNIPPET_FIELD.kind)?.value;
  return /** @type {SnippetSetting} */ ({
    id, name: field(SNIPPET_FIELD.name).value.trim() || command.split(/\s+/).slice(0, NAME_WORDS).join(' '),
    command, description: field(SNIPPET_FIELD.description).value.trim() || undefined, enter: field(SNIPPET_FIELD.enter).checked,
    ...kindFields({ kind, fill: fillToKeep(command, kind === SNIPPET_KIND.prompt, field(SNIPPET_FIELD.fill)?.checked) }),
  });
}

/**
 * The repository a saved snippet's id says it's in, or null for this computer's.
 * @param {string} id
 */
const rootOfId = id => (id.startsWith(`${SOURCE.repo}:`) ? id.slice(SOURCE.repo.length + 1).split('|')[0] : null);

/**
 * A list with a snippet put in its place (or at the end), or taken out when `next` is null.
 * @param {SnippetSetting[]} list
 * @param {string} id
 * @param {SnippetSetting | null} next
 */
function put(list, id, next) {
  const at = list.findIndex(x => x.id === id);
  if (!next) return list.filter(x => x.id !== id);
  return at < 0 ? [...list, next] : list.map(x => (x.id === id ? next : x));
}

/**
 * What a save did: the snippet's id now (a repository's snippet is known by its name), and whether it was written.
 * @typedef {{ id: string | null, ok: boolean }} Saved
 */

/**
 * Puts a snippet into this computer's (or takes it out, `next` null): in the state at once, for whoever draws the list
 * next; settings.js saves it a moment later.
 * @param {string} id
 * @param {SnippetSetting | null} next
 * @returns {Saved}
 */
function inComputer(id, next) {
  const snippets = put(state.settings.commands.snippets ?? [], id, next);
  state.settings.commands = { ...state.settings.commands, snippets };
  updateSettings(GROUPS.commands, { snippets });
  return { id: next?.id ?? null, ok: true };
}

/**
 * Puts a snippet into a repository's file (or takes it out, `next` null), and waits until it's written.
 * @param {string} root
 * @param {string} id
 * @param {SnippetSetting | null} next
 * @param {boolean} [onlyMe] keep the file out of git (as it was, when not given)
 * @returns {Promise<Saved>}
 */
async function inRepository(root, id, next, onlyMe) {
  const repo = repoAt(root) ?? await loadRepo(root);
  if (!repo) return { id: null, ok: false };
  const list = put(repo.snippets, id, next);
  const at = next ? list.indexOf(next) : -1;
  const error = await saveRepo(root, list, onlyMe ?? repo.onlyMe);
  if (error) {
    showToast({ text: `Couldn’t save ${REPO_FILE}: ${error}` });
    return { id: null, ok: false };
  }
  return { id: at >= 0 ? repo.snippets[at]?.id ?? null : null, ok: true };
}

/**
 * Saves a snippet by id where it's to be kept ('global', or IN_REPO and a repository's folder), taking it out of where
 * it was; deletes it when `next` is null. One that stays keeps its place in its list; one that moves goes to the end.
 * A move writes where it goes first, and takes it out of where it was only once that's written: a file that can't be
 * written leaves the snippet where it was, never nowhere.
 * @param {string} id
 * @param {SnippetSetting | null} next
 * @param {string} where
 * @param {{ onlyMe?: boolean }} [options] keep the repository's file out of git (as it was, when not given)
 * @returns {Promise<Saved>}
 */
export async function saveSnippet(id, next, where, { onlyMe } = {}) {
  const fromRoot = rootOfId(id);
  const toRoot = where.startsWith(IN_REPO) ? where.slice(IN_REPO.length) : null;
  // A repository's snippet moved to this computer gets an id of its own (a repository's is its name).
  if (next && !toRoot && fromRoot) next = { ...next, id: newSnippetId() };
  let saved = /** @type {Saved} */ ({ id: null, ok: true });
  if (next) saved = toRoot ? await inRepository(toRoot, id, next, onlyMe) : inComputer(id, next);
  // Out of where it was: deleted, or moved and now written where it went.
  if (saved.ok && (!next || fromRoot !== toRoot)) {
    if (fromRoot) await inRepository(fromRoot, id, null);
    else if ((state.settings.commands.snippets ?? []).some(x => x.id === id)) inComputer(id, null);
  }
  persist();
  emit(EVENTS.snippets);
  return saved;
}

export { newSnippetId };

/**
 * "Save as snippet" from a command that ran, or text selected in a terminal.
 * @param {string} command
 * @param {Tab} [where] the terminal it came from; the focused one when not given
 */
export const saveAsSnippet = (command, where) => editSnippet({ command, where });

/**
 * Snippets that belonged to a workspace (before repositories kept them) go to the repository its folder is in, or to
 * this computer's when it's in none; one of the same name already there isn't copied (a .termilly.yml's were copied
 * into its workspace, and are read from the file now). One that couldn't be written stays with its workspace, for the
 * next start.
 */
export async function moveWorkspaceSnippets() {
  for (const ws of state.workspaces.filter(w => w.snippets?.length)) {
    const old = /** @type {SnippetSetting[]} */ (ws.snippets);
    const repo = await loadRepo(ws.cwd);
    const have = new Set((repo ? repoSnippets(repo) : globalSnippets()).map(s => s.name.toLowerCase()));
    const where = repo ? `${IN_REPO}${repo.root}` : SOURCE.global;
    /** @type {SnippetSetting[]} */
    const left = [];
    for (const s of old.filter(x => !have.has(x.name.toLowerCase()))) {
      const copy = { ...s, id: newSnippetId() };
      if (!(await saveSnippet(copy.id, copy, where)).ok) left.push(s);
    }
    if (left.length) ws.snippets = left;
    else delete ws.snippets;
    persist();
  }
}

// ---- The palette, scripts and agents ----

/** Palette entries: one per snippet and task here, run in the focused terminal (a task in a new one). */
export const snippetCommands = () => allSnippets().map(s => ({
  label: `Snippet: ${s.name}`, keywords: `run saved command ${s.command} ${s.description ?? ''}`, hint: scopeLabel(s),
  run: () => setTimeout(() => runSnippet(s)),
}));

/** The snippets for `termilly snippet list` and the MCP server. */
export const listForApi = () => allSnippets().map(s => ({ name: s.name, command: s.command, description: s.description ?? null, variables: placeholders(s.command), scope: s.scope, kind: kindOf(s) }));

/**
 * Runs a snippet by name in a terminal for the API; every placeholder needs a value or a default.
 * @param {{ name: string, tab: Tab, vars?: Record<string, string> | null, beforeSend?: (tab: Tab) => void }} request
 */
export async function runForApi({ name, tab, vars, beforeSend }) {
  await loadRepo(folderOfTab(tab));
  const snippet = findSnippet(name, tab);
  if (!snippet) throw new Error(`No snippet named ${name}.`);
  const missing = missingValues(snippet.command, vars);
  if (missing.length) throw new Error(`The snippet needs values for: ${missing.join(', ')}.`);
  if (isPrompt(snippet)) {
    // A prompt goes in the agent's input as one text, not line by line as a command's lines go.
    if (!runningAgent(tab)) throw new Error(`Snippet ${name} is a prompt, and terminal ${tab.id} runs no agent.`);
    if (!(await sendPrompt(fill(snippet.command, vars ?? {}), tab, snippet.enter !== false, beforeSend))) {
      throw new Error(`Terminal ${tab.id} is on production, and the user said no.`);
    }
    return { id: tab.id, command: fill(snippet.command, vars ?? {}) };
  }
  const sent = await sendSnippet(snippet, vars ?? {}, [tab], beforeSend);
  if (!sent) throw new Error(`Terminal ${tab.id} is on production, and the user said no.`);
  return { id: tab.id, command: fill(snippet.command, vars ?? {}) };
}
