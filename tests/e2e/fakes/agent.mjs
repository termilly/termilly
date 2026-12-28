// @ts-check
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { emitKeypressEvents } from 'node:readline';
const [agent, ...args] = process.argv.slice(2);
if (process.env.E2E_AGENT_LOG) appendFileSync(process.env.E2E_AGENT_LOG, JSON.stringify({ agent, args, cwd: process.cwd(), pane: process.env.TERMILLY_PANE_ID ?? null }) + '\n');
// An agent team member's terminal (TERMILLY_TEAM): it plays its role from its brief, its last argument (teammember.mjs).
if (process.env.TERMILLY_TEAM && !(agent === 'codex' && args[0] === 'app-server')) {
  const { runMember } = await import('./teammember.mjs');
  // Claude resumes with `--resume <id>`, Codex with `resume <id>` (teamterminals.js).
  const at = args.findIndex(arg => arg === '--resume' || arg === 'resume');
  await runMember(String(args.at(-1) ?? ''), at >= 0 ? args[at + 1] ?? null : null);
  await new Promise(() => {}); // it lives as long as its terminal
}
// A worker's terminal (TERMILLY_WORKER): it does what its prompt, its last argument, says (worker.mjs). Not the
// shim's `codex --version` before it, which is no agent.
if (process.env.TERMILLY_WORKER && args[0] !== '--version' && !(agent === 'codex' && args[0] === 'app-server')) {
  const { runWorker } = await import('./worker.mjs');
  await runWorker(String(args.at(-1) ?? ''));
  await new Promise(() => {}); // it lives as long as its terminal
}
const scripts = process.env.E2E_AGENTS ? JSON.parse(readFileSync(process.env.E2E_AGENTS, 'utf8')) : {};
// The agent typed in a terminal, not `codex app-server`, which Termilly starts on its own for the account's limits:
// given the script, it would log Termilly's JSON on its stdin as typed keys. It finds no limits and ends.
const script = agent === 'codex' && args[0] === 'app-server' ? {} : scripts[agent] ?? {};
process.stdout.write(typeof script === 'string' ? script : script.stdout ?? `Fake ${agent} started\n`);
if (script.stderr) process.stderr.write(script.stderr);
if (!script.prompt || (script.prompt.exitCommand && !process.env.TERMILLY_PANE_ID)) process.exit(script.exitCode ?? 0);

// A real PTY uses raw mode; pipes let fixture tests exercise the same key parser without a desktop.
const log = event => {
  if (process.env.E2E_AGENT_KEYS_LOG) appendFileSync(process.env.E2E_AGENT_KEYS_LOG, JSON.stringify({ agent, ...event }) + '\n');
};
const finish = (reason, pick = null) => {
  log({ event: 'exit', reason, pick });
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.exit(script.exitCode ?? 0);
};

// Model a TUI that distinguishes Escape from the slash command typed shortly after it.
emitKeypressEvents(process.stdin, script.prompt.exitCommand ? { escapeCodeTimeout: 50 } : undefined);
if (process.stdin.isTTY) process.stdin.setRawMode(true);
// An input line (Codex's "› "), when asked for: what's typed shows after it, and Enter takes it (logged) and empties it.
const mark = script.prompt.input;
let typed = '';
/**
 * With prompt.hooks (a session's id), Termilly's hooks run as Codex runs them: the session's start only at its first
 * prompt, then the prompt. What they print for the agent to read is logged.
 */
let hooked = false;
function runHooks(prompt) {
  const session = script.prompt.hooks;
  if (!session) return;
  const run = (event, payload) => {
    const said = execFileSync(String(process.env.TERMILLY_HOOK_EXE), ['hook', '1', event, agent], { input: JSON.stringify({ session_id: session, cwd: process.cwd(), ...payload }), encoding: 'utf8' });
    log({ event: 'hook', name: event, said });
  };
  if (!hooked) run('SessionStart', { source: 'startup' });
  hooked = true;
  run('UserPromptSubmit', { prompt });
}
/** How many rows the input line took when last drawn. */
let inputRows = 1;
function redrawInput() {
  const width = process.stdout.columns || 80;
  // Only its own rows are cleared: a footer under it stays, as the real agents draw one.
  const up = inputRows > 1 ? `\x1b[${inputRows - 1}A` : '';
  process.stdout.write(`\r${up}${'\x1b[2K\x1b[1B'.repeat(inputRows - 1)}\x1b[2K${up}${mark}${typed}`);
  inputRows = `${mark}${typed}`.split(/\r|\n/).reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / width)), 0);
}
process.stdin.on('keypress', (text, key) => {
  log({ event: 'key', text: text ?? '', sequence: key.sequence, name: key.name ?? null });
  if (script.prompt.digitMoves) {
    movePointer(text, key);
    return;
  }
  if ((script.prompt.picks ?? ['1', '2', '3']).includes(text)) finish('pick', text);
  if (!mark) return;
  if (script.prompt.pictures) {
    pictureKey(text, key);
    return;
  }
  if (key.name === 'return') {
    log({ event: 'prompt', text: typed });
    if (script.prompt.exitCommand && typed === script.prompt.exitCommand) finish('command');
    runHooks(typed);
    typed = '';
    // As Codex does: something else on its screen changes first (its status), the input line empties a while after.
    process.stdout.write('\x1b7\x1b[H\x1b8');
    setTimeout(redrawInput, script.prompt.takeMs ?? 0);
    return;
  } else if (key.name === 'backspace') typed = typed.slice(0, -1);
  else if (text && !key.ctrl && !key.meta) typed += text;
  // As a TUI redraws its input line: a while after the key, not at once; a line longer than the screen is wide takes
  // more rows, and all of them are drawn again from the first.
  setTimeout(redrawInput, script.prompt.echoMs ?? 0);
});
process.stdin.resume();

// With prompt.digitMoves, a menu whose numbers only move its pointer, as Codex's hooks review: Enter takes the choice
// the pointer is on.
let pointed = '1';
const menuLines = () => script.prompt.lines.map(line => line.replace(/^[› ] (\d)\./, (_, n) => `${n === pointed ? '›' : ' '} ${n}.`));
function movePointer(text, key) {
  if (key.name === 'return') finish('pick', pointed);
  if (!/^\d$/.test(text ?? '')) return;
  pointed = text;
  process.stdout.write('\x1b[2J\x1b[H' + menuLines().join('\r\n') + '\r\n');
}

// With prompt.pictures, an input line that holds pictures as the agents do: Ctrl+V adds "[Image #N]" at the caret
// (with a space after it when pictures.space, as Codex), which is one step for Left, Right and Backspace; with
// pictures.renumber they're numbered again from 1 once one is removed, as Codex does.
/** @type {Array<{ char: string } | { picture: number }>} */
let steps = [];
let caret = 0;
let made = 0;
const stepText = step => ('picture' in step ? `[Image #${step.picture}]` : step.char);
const lineText = (to = steps.length) => steps.slice(0, to).map(stepText).join('');
const drawLine = () => setTimeout(() => process.stdout.write(`\r\x1b[2K${mark}${lineText()}\r\x1b[${mark.length + lineText(caret).length + 1}G`), script.prompt.echoMs ?? 0);
const insert = (...added) => { steps.splice(caret, 0, ...added); caret += added.length; };
function pictureKey(text, key) {
  const { space, renumber } = script.prompt.pictures;
  if (key.name === 'return') {
    log({ event: 'prompt', text: lineText() });
    steps = [];
    caret = 0;
  } else if (key.name === 'left') caret = Math.max(0, caret - 1);
  else if (key.name === 'right') caret = Math.min(steps.length, caret + 1);
  else if (key.name === 'backspace' && caret > 0) {
    const [gone] = steps.splice(--caret, 1);
    if ('picture' in gone && renumber) {
      made = 0;
      for (const step of steps) if ('picture' in step) step.picture = ++made;
    }
  } else if (key.ctrl && key.name === 'v') insert({ picture: ++made }, ...(space ? [{ char: ' ' }] : []));
  else if (text && !key.ctrl && !key.meta) insert(...[...text].map(char => ({ char })));
  drawLine();
}
setTimeout(() => finish('timeout'), script.prompt.timeoutMs ?? 60000);
// Its screen, drawn at once or, as an agent that loads quietly first, after drawAfterMs.
const draw = () => {
  // Home and erase removes the shell's command and history, making the above-choice fallback deterministic.
  process.stdout.write('\x1b[2J\x1b[H' + script.prompt.lines.join('\r\n') + '\r\n' + (mark ?? ''));
  // A footer under the input line, as Codex draws one (a blank row, then its status), the cursor back on the input line.
  if (script.prompt.footer) process.stdout.write('\x1b7\r\n' + script.prompt.footer.join('\r\n') + '\x1b8');
  log({ event: 'ready', raw: !!process.stdin.isTTY });
};
// What it shows meanwhile, when asked for (Codex 0.175: its input line, a moment before its hooks review), the cursor
// left on its last row.
if (script.prompt.firstLines) process.stdout.write('\x1b[2J\x1b[H' + script.prompt.firstLines.join('\r\n'));
if (script.prompt.drawAfterMs) setTimeout(draw, script.prompt.drawAfterMs);
else draw();



