// @ts-check
// A fake worker (tests/e2e/workers.e2e.mjs): started by fakes/agent.mjs in a worker's terminal (TERMILLY_WORKER set), it
// does what its prompt says, as a real agent would through Termilly's worker tools and hooks. "Ask first." makes it ask
// its starter and report once the answer is typed; "Say nothing." ends its turn with no report; "Exit at once." quits
// before a turn; else it reports.
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendFileSync } from 'node:fs';

const pane = process.env.TERMILLY_PANE_ID ?? '';
const pipe = process.env.TERMILLY_PIPE ?? '';
const session = `fake-${pane}`;
const log = (/** @type {object} */ event) => process.env.E2E_AGENT_LOG && appendFileSync(process.env.E2E_AGENT_LOG, JSON.stringify({ worker: true, pane, ...event }) + '\n');

/** One line to Termilly's pipe, and its answer. @param {object} message */
function send(message) {
  const path = process.platform === 'win32' ? `\\\\.\\pipe\\${pipe}` : join(tmpdir(), `CoreFxPipe_${pipe}`);
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    let reply = '';
    socket.on('connect', () => socket.write(JSON.stringify({ v: 1, pane, ...message }) + '\n'));
    socket.on('data', d => {
      reply += d;
      if (reply.includes('\n')) {
        socket.end();
        resolve(reply.trim() ? JSON.parse(reply) : null);
      }
    });
    socket.on('error', reject);
  });
}

/** A worker tool's call, as its MCP server makes it. @param {string} method @param {object} args */
async function call(method, args) {
  const reply = await send({ api: method, from: pane, ...args });
  log({ call: method, reply });
  return reply;
}

/** @param {string} prompt what it was started on */
export async function runWorker(prompt) {
  process.stdout.write('Fake worker started\r\n');
  log({ prompt });
  // Its agent quits before a turn, as one that crashes at its start.
  if (/Exit at once\./.test(prompt)) process.exit(1);
  await send({ event: 'UserPromptSubmit', session });
  if (/Say nothing\./.test(prompt)) return send({ event: 'Stop', session });
  if (!/Ask first\./.test(prompt)) {
    await call('worker_report', { summary: 'All good.\nNothing to fix.' });
    return send({ event: 'Stop', session });
  }
  await call('worker_ask', { question: 'Tests too?' });
  await send({ event: 'Stop', session });
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  let typed = '';
  process.stdin.on('data', async data => {
    typed += data.toString().replace(/\x1b\[20[01]~/g, '');
    if (!typed.includes('\r')) return;
    const answer = typed.split('\r')[0];
    typed = '';
    log({ typed: answer });
    await send({ event: 'UserPromptSubmit', session });
    await call('worker_report', { summary: `Done, as answered: ${answer}` });
    await send({ event: 'Stop', session });
  });
  process.stdin.resume();
  return null;
}
