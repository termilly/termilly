// Fails on code that asks which agent it is ("is it Codex? else Claude"): a third agent would be taken for one of them. What
// an agent supports is in its entry instead (wwwroot/js/agentkinds.js, src/Shared/AgentDefinitions.cs), or in a table by agent.
// Teams have Claude Code and Codex only, so TEAM_AGENT and TeamAgents aren't looked at.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['bin', 'obj', 'lib', 'node_modules', 'types']);
/** An agent, as the page and the app name it. */
const AGENT = String.raw`(?:AGENT_KIND\.(?:claude|codex)|AgentKinds\.(?:Claude|Codex)|AgentDefinitions\.(?:Claude|Codex)(?:\.Id)?)\b`;
/** Compared with one, on either side, or matched as a pattern. */
const ASKS = new RegExp(String.raw`(?:[!=]==?\s*|\bis (?:not )?|\bcase )${AGENT}|${AGENT}\s*[!=]==?`);
/** The files that may, each with its reason. */
const ALLOWED = new Map([
  ['src/Termilly.Agent/Protocol.cs', 'a hook message without an agent is Claude Code’s, as before there were others'],
  ['src/Termilly.App/Features/Agents.cs', 'Claude Code’s own files are written again when it exits'],
]);

const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : files(full);
  return entry.name.endsWith('.cs') || (entry.name.endsWith('.js') && full.includes('wwwroot')) ? [full] : [];
});

const used = new Set();
const found = files(path.join(repo, 'src')).flatMap(file => {
  const name = path.relative(repo, file).split(path.sep).join('/');
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).flatMap((line, i) => (ASKS.test(line) && !/^\s*(?:\/\/|\*)/.test(line) ? [`${name}:${i + 1}: ${line.trim()}`] : []));
  if (!lines.length || !ALLOWED.has(name)) return lines;
  used.add(name);
  return [];
});
const unused = [...ALLOWED.keys()].filter(name => !used.has(name));

if (found.length) console.error(`Asks which agent it is; say what the agent supports instead (agentkinds.js, AgentDefinitions.cs):\n${found.join('\n')}`);
if (unused.length) console.error(`No longer needs its exception in scripts/check-agents.mjs: ${unused.join(', ')}`);
process.exitCode = found.length || unused.length ? 1 : 0;
