// @ts-check
// The Usage window's figures over time: what the host measures here every two seconds (this computer, Termilly, its
// terminals), and what the other computers say: paired ones their own report, SSH ones over ssh. Only while the window
// is open; the last five minutes are kept, so a line doesn't start over when the window is closed and opened.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { state, isSsh, profileOf } from './store.js';
import { computersNow, askUsage } from './remotepc.js';
import { reportHere, readReport, readComputer } from './usagereport.js';
import { FULL } from './usagerules.js';
import { MINUTE_MS, SECOND_MS } from './util.js';

/** @typedef {import('./usagereport.js').UsageReport} UsageReport */
/** @typedef {import('./usagereport.js').ComputerUse} ComputerUse */
/** @typedef {import('./protocol.js').Host_usageMeasured} Measured */
/** One look: when, this computer's CPU and memory in percent, Termilly's CPU and each terminal's. @typedef {{ at: number, cpu: number, memory: number, app: number, terminals: Record<string, number> }} Look */
/** A paired computer: its last report (from `at`), null while it hasn't said one. @typedef {{ id: string, name: string, online: boolean, offSince: number | null, asked: boolean, at: number, report: UsageReport | null }} PairedUse */
/** A server SSH terminals are on. @typedef {{ id: string, name: string, asked: boolean, computer: ComputerUse | null }} ServerUse */

/** How often each is asked. */
const HERE_MS = 2 * SECOND_MS;
const PAIRED_MS = 10 * SECOND_MS;
const SERVERS_MS = 30 * SECOND_MS;
/** How long looks are kept. */
export const KEEP_MS = 5 * MINUTE_MS;

const now = {
  /** @type {Measured | null} */ measured: null,
  /** @type {Look[]} */ looks: [],
  /** @type {Map<string, PairedUse>} */ paired: new Map(),
  /** @type {Map<string, ServerUse>} */ servers: new Map(),
};

/** What the host measured last here, or null. */
export const measuredHere = () => now.measured;
/** The looks of the last `ms`. @param {number} ms */
export const looksOf = ms => now.looks.filter(l => l.at >= Date.now() - ms);
export const pairedUses = () => [...now.paired.values()];
export const serverUses = () => [...now.servers.values()];

/** This computer's report and the reachable paired ones', each with its name and, for a paired one, its id. */
export const reports = () => [
  { id: '', name: THIS_PC_NAME, report: { ...reportHere(), computer: now.measured?.computer ?? null } },
  ...pairedUses().flatMap(p => (p.online && p.report ? [{ id: p.id, name: p.name, report: p.report }] : [])),
];
export const THIS_PC_NAME = 'This PC';

async function measureHere() {
  const m = /** @type {Measured} */ (await request(PAGE.usageMeasure));
  now.measured = m;
  const at = Date.now();
  const c = m.computer;
  now.looks = [...looksOf(KEEP_MS), {
    at, cpu: c?.cpu ?? 0, memory: c?.memoryTotal ? (c.memoryUsed / c.memoryTotal) * FULL : 0, app: m.appCpu,
    terminals: Object.fromEntries(m.terminals.map(t => [t.id, t.cpu])),
  }];
}

/** The paired computers as they are now: a forgotten one goes, one gone offline while the window is open says since when. @param {boolean} [opening] */
function followPaired(opening = false) {
  const all = computersNow();
  for (const id of now.paired.keys()) if (!all.some(pc => pc.id === id)) now.paired.delete(id);
  for (const { id, name, online } of all) {
    const was = now.paired.get(id);
    now.paired.set(id, { id, name, online, offSince: online ? null : was?.online && !opening ? Date.now() : was?.offSince ?? null, at: was?.at ?? 0, asked: was?.asked ?? false, report: was?.report ?? null });
  }
}

async function askPaired() {
  followPaired();
  await Promise.all(pairedUses().filter(p => p.online).map(async p => {
    const report = readReport(await askUsage(p.id));
    const still = now.paired.get(p.id);
    if (still) Object.assign(still, { report, asked: true, at: Date.now() });
  }));
}

/** The servers of the SSH terminals open now, each once, with a terminal that's on it. */
const sshTabs = () => new Map([...state.tabs.values()].filter(t => !t.virtual && isSsh(t)).map(t => [t.profile, t]));

function followServers() {
  const tabs = sshTabs();
  for (const id of now.servers.keys()) if (!tabs.has(id)) now.servers.delete(id);
  for (const [id, tab] of tabs) if (!now.servers.has(id)) now.servers.set(id, { id, name: profileOf(tab)?.name ?? '', asked: false, computer: null });
  return tabs;
}

async function askServers() {
  await Promise.all([...followServers()].map(async ([id, tab]) => {
    const answer = await request(PAGE.usageServer, { id: tab.id });
    const server = now.servers.get(id);
    if (server) Object.assign(server, { asked: true, computer: answer?.computer ? readComputer(answer.computer) : null });
  }));
}

/**
 * Asks again and again until stopped, never twice at once, and not while the window is out of sight.
 * @param {() => Promise<void>} ask
 * @param {number} every
 * @param {() => void} changed
 */
function repeat(ask, every, changed) {
  let busy = false;
  const go = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try {
      await ask();
    } finally {
      busy = false;
    }
    changed();
  };
  void go();
  const timer = setInterval(() => void go(), every);
  return () => clearInterval(timer);
}

/**
 * Starts asking all of them; the servers, each a connection of its own, only while `serversShown`.
 * @param {() => void} changed
 * @param {() => boolean} serversShown
 * @returns {() => void} stops
 */
export function startSampling(changed, serversShown) {
  send(PAGE.portsTerminals);
  followPaired(true);
  followServers();
  const stops = [repeat(measureHere, HERE_MS, changed), repeat(askPaired, PAIRED_MS, changed),
    repeat(async () => { if (serversShown()) await askServers(); else followServers(); }, SERVERS_MS, changed)];
  return () => stops.forEach(stop => stop());
}

/** Asks the servers now: their topic was picked. @param {() => void} changed */
export const askServersNow = changed => void askServers().then(changed);
