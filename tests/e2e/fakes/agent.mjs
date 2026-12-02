// @ts-check
import { appendFileSync, readFileSync } from 'node:fs';
import { emitKeypressEvents } from 'node:readline';
const [agent, ...args] = process.argv.slice(2);
if (process.env.E2E_AGENT_LOG) appendFileSync(process.env.E2E_AGENT_LOG, JSON.stringify({ agent, args, cwd: process.cwd() }) + '\n');
// An agent team member's terminal (TERMILLY_TEAM): it plays its role from its brief, its last argument (teammember.mjs).
if (process.env.TERMILLY_TEAM && !(agent === 'codex' && args[0] === 'app-server')) {
  const { runMember } = await import('./teammember.mjs');
  // Claude resumes with `--resume <id>`, Codex with `resume <id>` (teamterminals.js).
  const at = args.findIndex(arg => arg === '--resume' || arg === 'resume');
  await runMember(String(args.at(-1) ?? ''), at >= 0 ? args[at + 1] ?? null : null);
  await new Promise(() => {}); // it lives as long as its terminal
}
const scripts = process.env.E2E_AGENTS ? JSON.parse(readFileSync(process.env.E2E_AGENTS, 'utf8')) : {};
// The agent typed in a terminal, not `codex app-server`, which Termilly starts on its own for the account's limits:
// given the script, it would log Termilly's JSON on its stdin as typed keys. It finds no limits and ends.
const script = agent === 'codex' && args[0] === 'app-server' ? {} : scripts[agent] ?? {};
process.stdout.write(typeof script === 'string' ? script : script.stdout ?? `Fake ${agent} started\n`);
if (script.stderr) process.stderr.write(script.stderr);
if (!script.prompt) process.exit(script.exitCode ?? 0);

// A real PTY uses raw mode; pipes let fixture tests exercise the same key parser without a desktop.
const log = event => {
  if (process.env.E2E_AGENT_KEYS_LOG) appendFileSync(process.env.E2E_AGENT_KEYS_LOG, JSON.stringify({ agent, ...event }) + '\n');
};
const finish = (reason, pick = null) => {
  log({ event: 'exit', reason, pick });
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.exit(script.exitCode ?? 0);
};

emitKeypressEvents(process.stdin);
if (process.stdin.isTTY) process.stdin.setRawMode(true);
// An input line (Codex's "› "), when asked for: what's typed shows after it, and Enter takes it (logged) and empties it.
const mark = script.prompt.input;
let typed = '';
process.stdin.on('keypress', (text, key) => {
  log({ event: 'key', text: text ?? '', sequence: key.sequence, name: key.name ?? null });
  if ((script.prompt.picks ?? ['1', '2', '3']).includes(text)) finish('pick', text);
  if (!mark) return;
  if (key.name === 'return') {
    log({ event: 'prompt', text: typed });
    typed = '';
    // As Codex does: something else on its screen changes first (its status), the input line empties a while after.
    process.stdout.write('\x1b7\x1b[H\x1b8');
    setTimeout(() => process.stdout.write(`\r\x1b[2K${mark}`), script.prompt.takeMs ?? 0);
    return;
  } else if (key.name === 'backspace') typed = typed.slice(0, -1);
  else if (text && !key.ctrl && !key.meta) typed += text;
  // As a TUI redraws its input line: a while after the key, not at once.
  setTimeout(() => process.stdout.write(`\r\x1b[2K${mark}${typed}`), script.prompt.echoMs ?? 0);
});
process.stdin.resume();
setTimeout(() => finish('timeout'), script.prompt.timeoutMs ?? 60000);
// Its screen, drawn at once or, as an agent that loads quietly first, after drawAfterMs.
const draw = () => {
  // Home and erase removes the shell's command and history, making the above-choice fallback deterministic.
  process.stdout.write('\x1b[2J\x1b[H' + script.prompt.lines.join('\r\n') + '\r\n' + (mark ?? ''));
  // A footer under the input line, as Codex draws one (a blank row, then its status), the cursor back on the input line.
  if (script.prompt.footer) process.stdout.write('\x1b7\r\n' + script.prompt.footer.join('\r\n') + '\x1b8');
  log({ event: 'ready', raw: !!process.stdin.isTTY });
};
if (script.prompt.drawAfterMs) setTimeout(draw, script.prompt.drawAfterMs);
else draw();



