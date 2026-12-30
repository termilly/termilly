// @ts-check
// The More menu of a code block in a chat: its steps, where to send the code, and every block at once.

import { ICONS } from './ui.js';
import { state, emit, EVENTS, tabTitle, runningAgent, isRemote } from './store.js';
import { SEPARATOR } from './popups.js';
import { SETTING_VALUES } from './constants.js';
import { codeText, isOneLine, titleOf, SCRIPT_KIND } from './codeblocks.js';
import { stepsOf } from './codehtml.js';
import { pasteInto } from './terminals.js';
import { saveAsSnippet } from './snippets.js';
import { putPrompt } from './agentbox.js';
import { tabFolder } from './gitstatus.js';
import { request } from './host.js';
import { PAGE } from './protocol.js';
import { showToast } from './toasts.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./codehtml.js').CodeView} CodeView */

const { codeStep: STEP } = SETTING_VALUES;
/** @type {Readonly<Record<string, string>>} */
const STEP_LABEL = Object.freeze({ [STEP.bar]: 'Collapsed', [STEP.card]: 'As a card', [STEP.beside]: 'Beside the chat' });
/** @type {Readonly<Record<string, string>>} */
const SCRIPT_ENDS = Object.freeze({ [SCRIPT_KIND.powerShell]: 'ps1', [SCRIPT_KIND.posix]: 'sh', [SCRIPT_KIND.cmd]: 'cmd' });
/** What files in a language end in, where its name isn't it. @type {Readonly<Record<string, string>>} */
const FILE_ENDS = Object.freeze({ javascript: 'js', typescript: 'ts', python: 'py', csharp: 'cs', markdown: 'md', rust: 'rs', ruby: 'rb', kotlin: 'kt', perl: 'pl', yaml: 'yml' });
const PLAIN_END = 'txt';

/** @param {import('./codeblocks.js').CodeBlock} block */
const fileEnd = ({ shell, language }) => (shell ? SCRIPT_ENDS[shell] : language ? FILE_ENDS[language] ?? language : PLAIN_END);

/** Offers it in the chat's folder, under a name with the language's ending. @param {Tab} tab @param {import('./codeblocks.js').CodeBlock} block */
async function saveFile(tab, block) {
  const name = `${block.shell ? 'script' : 'code'}.${fileEnd(block)}`, folder = isRemote(tab) ? null : tabFolder(tab);
  const saved = /** @type {import('./protocol.js').Host_scriptKept} */ (await request(PAGE.scriptSave, { text: `${codeText(block)}\n`, name, folder }));
  if (saved.error) showToast({ text: `Not saved: ${saved.error}` });
}

/** The shells in the chat's workspace the code can be typed into. @param {Tab} tab @param {string} text @returns {MenuEntry[]} */
const shellsHere = (tab, text) => [...state.tabs.values()].filter(t => t !== tab && t.wsId === tab.wsId && !t.exited && !t.virtual && !runningAgent(t))
  .map(t => ({ label: tabTitle(t), icon: ICONS.terminal, action: () => pasteInto(t, text) }));

/** A line under these entries, if there are any. @param {MenuEntry[]} entries @returns {MenuEntry[]} */
const separated = entries => (entries.length ? [SEPARATOR] : []);

/**
 * @param {Tab} tab the chat
 * @param {CodeView} view
 * @param {{ go: (step: string) => void, all: (step: string) => void, run: () => void }} does
 * @returns {MenuEntry[]}
 */
export function codeMenu(tab, { block, step, runs }, { go, all, run }) {
  const text = codeText(block), shells = shellsHere(tab, text);
  /** @type {MenuEntry[]} */
  const steps = stepsOf(block).map(to => ({ label: STEP_LABEL[to], picked: to === step, pickHint: ICONS.viewTick, action: () => go(to) }));
  return [
    ...steps, ...separated(steps),
    ...(runs ? [{ label: 'Run in a new terminal', icon: ICONS.play, action: run }] : []),
    ...(shells.length ? [{ label: 'Type into a terminal', icon: ICONS.terminal, submenu: () => shells }] : []),
    { label: 'Put in the message box', icon: ICONS.copy, action: () => putPrompt(tab, text, false) },
    SEPARATOR,
    { label: 'Save as a file', icon: ICONS.save, action: () => saveFile(tab, block) },
    ...(block.shell ? [{ label: 'Save as a snippet', icon: ICONS.snippet, action: () => saveAsSnippet(text, tab) }] : []),
    { label: 'Open in Notepad', icon: ICONS.note, action: () => emit(EVENTS.newNotepadPage, { name: titleOf(block), text }) },
    ...(isOneLine(block) ? [] : /** @type {MenuEntry[]} */ ([SEPARATOR, { label: 'Collapse all code', action: () => all(STEP.bar) }, { label: 'Show all code as cards', action: () => all(STEP.card) }])),
  ];
}
