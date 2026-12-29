// @ts-check
// The compact view's prompt box (js/compact.js): Enter sends what's in it, Ctrl+Enter to a new worktree. With nothing in it, the keys an agent's
// own screen answers go to the agent: Esc (stop, back), Shift+Tab (its mode), Up and Down while its own screen shows
// (a menu, a panel) and Enter (pick). Otherwise Up and Down bring back the earlier prompts (prompthistory.js). A prompt the agent suggests shows dim in the empty box, and Right arrow puts it in to edit or
// send. "/" at the start lists the agent's commands, and "@" offers the files of its folder, in a list
// above the box: Up and Down move in it, Enter or Tab takes one, Esc closes it.

import { PAGE } from './protocol.js';
import { request, mac } from './host.js';
import { escapeHtml } from './ui.js';
import { find, scrollIntoList } from './dom.js';
import { AGENT_KIND } from './constants.js';
import { INPUT } from './compactcomposer.js';
import { BACK_TAB } from './compactmoderules.js';
import { SNIPPET_WORD, promptPicks, usePrompt, taskPicks, taskWordPicks, withTask } from './compactsnippets.js';
import { TODO_WORD } from './todomention.js';
import { MentionPicker } from './mentionpicker.js';
import { ISSUE_WORD } from './issuemention.js';
import { IssueMentions } from './compactissues.js';
import { isRemote } from './store.js';
import { promptHistory } from './prompthistory.js';
import { BOX_KEY, asksWorktree } from './compactkeyrules.js';
import { wordStep, wordMove } from './wordkeys.js';

/** The keys that go to the agent from an empty box, as its terminal would get them. */
const PASS_KEYS = Object.freeze({ Escape: '\x1b', ArrowUp: '\x1b[A', ArrowDown: '\x1b[B', Enter: '\r' });
/** The keys that walk through the earlier prompts, unless the agent's own screen shows. */
const ARROWS = Object.freeze({ up: 'ArrowUp', down: 'ArrowDown' });
/** The key that takes the prompt the agent suggests, as in its own input line. */
const ARROW_RIGHT = 'ArrowRight';
/** The word being typed at the caret: a command at the box's start, or a file after an @. */
const COMMAND_WORD = /^\/(\S*)$/;
const FILE_WORD = /(^|\s)@(\S*)$/;
/** A file search waits this long after the last key. */
const FILE_DELAY_MS = 150;
/** What the word at the caret is: a command, a file, "snippet:", a {{todo}} in the box, or todo: (a task by its id). */
const WORD = Object.freeze({ command: 'command', file: 'file', snippet: 'snippet', todo: 'todo' });
/** The list's item the keys are on. */
const ON = 'on';
/** The list shows at most this many. */
const MAX_SHOWN = 12;

/**
 * Each agent's own commands, as its "/" list offers them (the ones a box can start; any other can still be typed).
 * @type {Readonly<Record<string, ReadonlyArray<[string, string]>>>}
 */
const COMMANDS = Object.freeze({
  [AGENT_KIND.claude]: [
    ['/model', 'Pick the model'], ['/clear', 'Start a new conversation'], ['/compact', 'Summarise the conversation to free context'],
    ['/resume', 'Go back to an earlier conversation'], ['/context', 'What fills the context'], ['/usage', 'Plan limits used'],
    ['/status', 'Version, model and account'], ['/config', 'Settings'], ['/permissions', 'What it may do without asking'],
    ['/agents', 'Subagents'], ['/mcp', 'MCP servers'], ['/memory', 'Edit its memory files'], ['/hooks', 'Hooks'],
    ['/init', 'Write a CLAUDE.md for this project'], ['/review', 'Review a pull request'], ['/help', 'Help'],
  ],
  [AGENT_KIND.codex]: [
    ['/model', 'Pick the model and reasoning effort'], ['/new', 'Start a new conversation'], ['/compact', 'Summarise the conversation to free context'],
    ['/resume', 'Go back to an earlier conversation'], ['/permissions', 'What it may do without asking'], ['/status', 'Session settings and limits'],
    ['/diff', 'Show the changes, untracked files too'], ['/review', 'Review the changes'], ['/mention', 'Mention a file'],
    ['/init', 'Write an AGENTS.md for this project'],
  ],
});

/**
 * @typedef {{ value: string, label: string, detail: string }} Pick
 * @typedef {{ tab: Tab, input: HTMLTextAreaElement, mentions: MentionPicker, issues: IssueMentions, list: HTMLElement, picks: Pick[], at: number,
 *   word: { kind: string, start: number } | null, timer: number, asked: number, leftTodo: boolean,
 *   history: ReturnType<typeof promptHistory>, recalling: boolean }} InputState
 * @typedef {{ submit: (toWorktree: boolean) => void, passKey: (data: string) => void, agent: () => string | null, folder: () => string | null,
 *   backHere?: () => boolean, cardKey: (e: KeyboardEvent) => boolean, suggestion: () => string | null, hasPictures: () => boolean,
 *   prompts: () => string[], ownScreen: () => boolean, listsCommands: () => boolean, openCommands: () => void }} InputHooks
 *   submit: sends the box, to a new worktree where asked and one can be made;
 *   backHere: the next prompt goes to the agent here again (js/nextprompt.js), false when it did already;
 *   prompts: the prompts sent so far, oldest first; ownScreen: whether the agent's own screen shows (a menu, a panel);
 *   listsCommands: whether the agent's "/" commands are screens of its own (agentkinds.js); openCommands: shows them
 */

/**
 * Wires the prompt box of a compact view: its keys, and its list of commands and files.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {InputHooks} hooks
 */
export function wireInput(tab, el, hooks) {
  const input = /** @type {HTMLTextAreaElement} */ (find(el, INPUT));
  const mentions = new MentionPicker(input, el);
  /** @type {InputState} */
  const s = { tab, input, mentions, issues: new IssueMentions(mentions), list: find(el, '.cv-picks'), picks: [], at: 0, word: null, timer: 0, asked: 0, leftTodo: false, history: promptHistory(), recalling: false };
  input.addEventListener('keydown', e => onKey(s, e, hooks));
  input.addEventListener('input', () => {
    if (!s.recalling) s.history.typed();
    findWord(s, hooks);
  });
  // A click in the list moves the focus about (the pane gives its terminal the focus, which hands it back to the box):
  // the list closes only if the box is left for good.
  input.addEventListener('blur', () => setTimeout(() => { if (input.ownerDocument.activeElement !== input) close(s); }));
  s.list.addEventListener('mousedown', e => {
    const item = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest('[data-pick]'));
    if (!item) return;
    e.preventDefault(); // the box keeps the focus
    take(s, Number(item.dataset.pick));
  });
  return s.mentions;
}

/**
 * @param {InputState} s
 * @param {KeyboardEvent} e
 * @param {InputHooks} hooks
 */
function onKey(s, e, hooks) {
  if (e.isComposing) return;
  if (s.mentions.key(e) || (s.picks.length && listKey(s, e))) {
    e.preventDefault();
    return;
  }
  // Pictures in it (compactpictures.js) are something to send: Enter sends them, Up and Down stay in the box.
  const empty = !s.input.value && !hooks.hasPictures();
  // A question waiting on its card takes the keys of an empty box: its choices, by arrows, Enter or number.
  if (empty && hooks.cardKey(e)) {
    e.preventDefault();
    return;
  }
  // The next prompt was to go to a new agent: Esc brings it back here, and the agent at work isn't stopped.
  if (empty && e.key === 'Escape' && hooks.backHere?.()) {
    e.preventDefault();
    return;
  }
  if (historyKey(s, e, hooks) || wordKey(s, e)) {
    e.preventDefault();
    return;
  }
  const suggestion = empty && !s.input.readOnly && e.key === ARROW_RIGHT && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey ? hooks.suggestion() : null;
  if (suggestion) {
    e.preventDefault();
    s.input.value = suggestion;
    s.input.setSelectionRange(suggestion.length, suggestion.length);
    s.input.dispatchEvent(new Event('input')); // the box fits its text
  } else if (empty && e.key === BOX_KEY.command && !e.ctrlKey && !e.altKey && !e.metaKey && hooks.listsCommands()) {
    // Its commands are screens of its own: its terminal shows for them, the "/" typed into it.
    e.preventDefault();
    hooks.openCommands();
  } else if (e.key === 'Tab' && e.shiftKey && empty) {
    e.preventDefault();
    hooks.passKey(BACK_TAB);
  } else if (empty && !e.shiftKey && !e.ctrlKey && !e.altKey && e.key in PASS_KEYS) {
    e.preventDefault();
    hooks.passKey(/** @type {Record<string, string>} */ (PASS_KEYS)[e.key]);
  } else if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    hooks.submit(asksWorktree(e));
  }
}

/**
 * Up or Down, unless the agent's own screen shows: an earlier prompt in the box, true when the key was taken. An empty
 * box with none to bring back keeps the key too (the agent's own history would only show in its hidden input line).
 * @param {InputState} s
 * @param {KeyboardEvent} e
 * @param {InputHooks} hooks
 */
function historyKey(s, e, hooks) {
  const up = e.key === ARROWS.up;
  if ((!up && e.key !== ARROWS.down) || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return false;
  if (hooks.ownScreen() || hooks.hasPictures() || s.input.readOnly) return false;
  const box = { value: s.input.value, caret: s.input.selectionStart ?? s.input.value.length };
  const text = up ? s.history.up(box, hooks.prompts()) : s.history.down(box, hooks.prompts());
  if (text === null) return !s.input.value;
  s.input.value = text;
  s.input.setSelectionRange(text.length, text.length);
  s.recalling = true;
  s.input.dispatchEvent(new Event('input')); // the box fits its text
  s.recalling = false;
  close(s); // a prompt brought back that starts with / or @ isn't being typed: no list
  return true;
}

/**
 * Ctrl+Left/Right on macOS: the caret a word on, Shift selecting it, as the keys do on Windows and Linux (macOS takes
 * them to the line's ends). True when the key was taken.
 * @param {InputState} s
 * @param {KeyboardEvent} e
 */
function wordKey(s, e) {
  const step = mac ? wordStep(e) : null;
  if (!step) return false;
  const { selectionStart, selectionEnd, selectionDirection, value } = s.input;
  const to = wordMove(value, { start: selectionStart ?? value.length, end: selectionEnd ?? value.length, direction: selectionDirection ?? '' }, step);
  s.input.setSelectionRange(to.start, to.end, /** @type {'forward' | 'backward'} */ (to.direction));
  return true;
}

/**
 * The list's own keys while it shows: true when the key was its.
 * @param {InputState} s
 * @param {KeyboardEvent} e
 */
function listKey(s, e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    s.at = (s.at + (e.key === 'ArrowDown' ? 1 : -1) + s.picks.length) % s.picks.length;
    draw(s);
  } else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') take(s, s.at);
  else if (e.key === 'Escape') {
    // Esc on the task list leaves the {{todo}} as it is, and the list away until it's typed again.
    s.leftTodo = s.word?.kind === WORD.todo;
    close(s);
  } else return false;
  return true;
}

/**
 * Where a picker's word (todo:, gitissue:) starts: after the space before it.
 * @param {string} before the text before the caret
 * @param {RegExpExecArray} word
 */
const wordStart = (before, word) => before.length - word[0].length + word[1].length;

/**
 * The word at the caret: a command or a file to offer, or none (the list closes).
 * @param {InputState} s
 * @param {InputHooks} hooks
 */
function findWord(s, hooks) {
  const before = s.input.value.slice(0, s.input.selectionStart ?? s.input.value.length);
  const command = COMMAND_WORD.exec(before);
  const file = FILE_WORD.exec(before);
  const snippet = SNIPPET_WORD.exec(before);
  // This computer's tasks mean nothing to a paired computer's agent.
  const taskWord = s.tab.virtual ? null : TODO_WORD.exec(before);
  const issueWord = ISSUE_WORD.exec(before);
  const todo = s.tab.virtual ? [] : taskPicks(s.input.value);
  if (!todo.length) s.leftTodo = false;
  const tasks = s.leftTodo ? [] : todo;
  clearTimeout(s.timer);
  if (!issueWord || snippet) s.issues.forget();
  if (!(taskWord || issueWord) || snippet) s.mentions.close();
  if (snippet) {
    s.word = { kind: WORD.snippet, start: 0 };
    show(s, promptPicks(s.tab, snippet[1]));
  } else if (taskWord) {
    close(s);
    s.mentions.show('To do', taskWordPicks(), wordStart(before, taskWord), taskWord[2]);
  } else if (issueWord) {
    close(s);
    // gh runs on this computer: a remote terminal's folder is on its server.
    s.issues.offer(isRemote(s.tab) || s.tab.virtual ? null : hooks.folder(), wordStart(before, issueWord), issueWord[2]);
  } else if (command) {
    s.word = { kind: WORD.command, start: 0 };
    const typed = `/${command[1]}`.toLowerCase();
    show(s, (COMMANDS[hooks.agent() ?? ''] ?? []).filter(([name]) => name.startsWith(typed)).map(([name, detail]) => ({ value: name, label: name, detail })));
  } else if (file && hooks.folder()) {
    s.word = { kind: WORD.file, start: before.length - file[2].length - 1 };
    // What was found for the word before it changed is no answer to it: gone at once, and any answer still to come.
    s.asked++;
    show(s, []);
    s.timer = window.setTimeout(() => findFiles(s, /** @type {string} */ (hooks.folder()), file[2]), FILE_DELAY_MS);
  } else if (tasks.length) {
    s.word = { kind: WORD.todo, start: 0 };
    show(s, tasks, tasks.length); // every open task: it can't be narrowed by typing, the list scrolls
  } else close(s);
}

/**
 * Asks the host for the files that match; an answer to an older question is dropped.
 * @param {InputState} s
 * @param {string} dir
 * @param {string} text
 */
async function findFiles(s, dir, text) {
  const asked = ++s.asked;
  if (s.tab.virtual) return show(s, []); // a paired computer's files aren't here to list
  const m = await request(PAGE.compactFiles, { id: s.tab.id, dir, text });
  if (asked !== s.asked || s.word?.kind !== WORD.file) return;
  show(s, (m.paths ?? []).map((/** @type {string} */ path) => ({ value: `@${path}`, label: path, detail: '' })));
}

/**
 * @param {InputState} s
 * @param {Pick[]} picks
 * @param {number} [most]
 */
function show(s, picks, most = MAX_SHOWN) {
  s.picks = picks.slice(0, most);
  s.at = 0;
  draw(s);
}

/** @param {InputState} s */
function draw(s) {
  s.list.hidden = !s.picks.length;
  s.list.innerHTML = s.picks.map((p, i) => `<div class="cv-pick${i === s.at ? ` ${ON}` : ''}" data-pick="${i}">`
    + `<span>${escapeHtml(p.label)}</span>${p.detail ? `<small>${escapeHtml(p.detail)}</small>` : ''}</div>`).join('');
  const on = s.list.querySelector(`.${ON}`);
  if (on) scrollIntoList(s.list, on);
}

/** @param {InputState} s */
function close(s) {
  clearTimeout(s.timer);
  s.asked++;
  s.word = null;
  show(s, []);
}

/**
 * A saved prompt in place of "snippet:", or a task for the box's {{todo}}s, the caret where the prompt ends.
 * @param {InputState} s
 * @param {string} kind
 * @param {string} id the prompt's, or the task's
 * @param {string} after what's after the caret
 */
function takeWhole(s, kind, id, after) {
  close(s);
  const value = s.input.value;
  if (kind === WORD.snippet) {
    putText(s, after, 0);
    // Cancelled in its run form: what was typed comes back.
    usePrompt(s.tab, id).then(went => { if (!went && s.input.value === after) putText(s, value, value.length - after.length); });
    return;
  }
  // The caret stays after what it was after: values filled in before it move it on, those after it don't.
  const caret = s.input.selectionStart ?? value.length;
  putText(s, withTask(value, id), withTask(value.slice(0, caret), id).length);
}

/**
 * The box's text, the caret, and the box fitted to it.
 * @param {InputState} s
 * @param {string} text
 * @param {number} caret
 */
function putText(s, text, caret) {
  s.input.value = text;
  s.input.setSelectionRange(caret, caret);
  s.input.dispatchEvent(new Event('input'));
}

/**
 * Puts a pick in the box in place of the word it was for, with a space after it.
 * @param {InputState} s
 * @param {number} i
 */
function take(s, i) {
  const pick = s.picks[i];
  const word = s.word;
  if (!pick || !word) return;
  const value = s.input.value;
  const caret = s.input.selectionStart ?? value.length;
  if (word.kind === WORD.snippet || word.kind === WORD.todo) {
    takeWhole(s, word.kind, pick.value, value.slice(caret));
    return;
  }
  const text = `${pick.value} `;
  s.input.value = value.slice(0, word.start) + text + value.slice(caret);
  s.input.setSelectionRange(word.start + text.length, word.start + text.length);
  close(s);
  s.input.dispatchEvent(new Event('input')); // the box fits its text
}
