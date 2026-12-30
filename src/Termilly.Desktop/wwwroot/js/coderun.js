// @ts-check
// Runs a code block of a chat in a new terminal, which stays behind the chat, and follows how it stands.

import { state, on, wsById, profileOf, defaultProfile, isRemote, EVENTS } from './store.js';
import { newTab, focusTab, focusedTab } from './panes.js';
import { leaveInFront } from './sentprompts.js';
import { tabFolder } from './gitstatus.js';
import { confirmProduction } from './environments.js';
import { request, send } from './host.js';
import { PAGE } from './protocol.js';
import { showToast } from './toasts.js';
import { codeText } from './codeblocks.js';
import { runPlan, runsFile, runsIn } from './coderules.js';
import { RUN } from './codehtml.js';

/** @typedef {import('./codeblocks.js').CodeBlock} CodeBlock */
/** @typedef {{ tab: Tab, chat: Tab, stands: string | null, changed: () => void, stopping?: boolean }} CodeRun the terminal it runs in, and how it stands (RUN; null: that terminal closed) */

/** Ctrl+C. */
const INTERRUPT = '\x03';
/** The runs in terminals still open, by their terminal. @type {Map<string, CodeRun>} */
const runs = new Map();

/** How a block would run from this chat, or null. Not from another computer's terminal shown here. @param {Tab} chat @param {CodeBlock} block */
export const planFor = (chat, block) => (chat.virtual ? null
  : runPlan(block, { own: profileOf(chat), usual: state.profiles.find(p => p.id === defaultProfile()), all: state.profiles }, { remote: isRemote(chat), folder: chat.remoteCwd ?? null }));

/** The command that runs it: itself, or its file's. @param {CodeBlock} block @param {import('./coderules.js').RunPlan} plan @returns {Promise<string | null>} */
async function commandOf(block, { file, folder }) {
  if (!file) return folder ? runsIn(folder, codeText(block).trim()) : codeText(block).trim();
  const shell = /** @type {string} */ (block.shell);
  const kept = /** @type {import('./protocol.js').Host_scriptKept} */ (await request(PAGE.scriptKeep, { text: codeText(block), shell }));
  if (kept.path) return runsFile(shell, kept.path);
  showToast({ text: `Not run: ${kept.error}` });
  return null;
}

/**
 * Runs a block in a new terminal in the chat's folder.
 * @param {Tab} chat
 * @param {CodeBlock} block
 * @param {() => void} changed called when how it stands changes
 * @returns {Promise<CodeRun | null>} null: it can't be, or the user said no
 */
export async function runCode(chat, block, changed) {
  const plan = planFor(chat, block);
  if (!plan) return null;
  if (plan.profile === chat.profile && !(await confirmProduction([chat], 'Run the code', codeText(block)))) return null;
  const command = await commandOf(block, plan);
  const ws = wsById(chat.wsId);
  if (!command || !ws) return null;
  const inUse = focusedTab(), shown = ws.focusId ?? null;
  const tab = newTab({ wsId: ws.id, profile: plan.profile, cwd: isRemote(chat) ? null : tabFolder(chat), command, behind: true });
  leaveInFront(ws, shown, inUse);
  const run = { tab, chat, stands: RUN.opened, changed };
  runs.set(tab.id, run);
  return run;
}

/** @param {CodeRun} run */
export const showRun = run => focusTab(run.tab);

/** @param {CodeRun} run */
export function stopRun(run) {
  run.stopping = true;
  send(PAGE.input, { id: run.tab.id, data: INTERRUPT });
}

/** @param {string} id its terminal @param {(run: CodeRun) => string | null} next how it stands now */
function follow(id, next) {
  const run = runs.get(id);
  if (!run) return;
  run.stands = next(run);
  run.changed();
}

on(EVENTS.commandStarted, (/** @type {Tab} */ tab) => follow(tab.id, run => (run.stands === RUN.opened ? RUN.running : run.stands)));
on(EVENTS.commandEnding, (/** @type {{ tab: Tab, exitCode: number | null }} */ { tab, exitCode }) => {
  // What the user runs there afterwards says nothing of the script.
  if (runs.get(tab.id)?.stands !== RUN.running) return;
  follow(tab.id, run => (run.stopping ? RUN.stopped : exitCode ? RUN.failed : RUN.finished));
});
// With its terminal gone there's nothing to show.
on(EVENTS.tabClosed, (/** @type {Tab} */ tab) => {
  follow(tab.id, () => null);
  runs.delete(tab.id);
  for (const [id, run] of runs) if (run.chat === tab) runs.delete(id);
});
