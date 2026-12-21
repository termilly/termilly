// @ts-check
// git clone's progress, as rules (js/clones.js keeps the clones, js/newworkspacesource.js and the status bars show
// them): the step a progress line says, how far it got and how fast, how far the whole clone is, and whether a
// command typed in a shell clones a repository, and which. The same lines come from a clone the window runs
// (RepoClone.cs, git --progress) and from one typed in a terminal. No DOM.

import { repoName } from './newworkspacerules.js';

/** A clone's steps, in order: the server counts what to send, it comes, git puts it together, the files are written. */
export const CLONE_STEP = Object.freeze({ counting: 'counting', receiving: 'receiving', resolving: 'resolving', checkingOut: 'checkingOut' });
/** @type {readonly string[]} */
export const CLONE_STEPS = Object.freeze([CLONE_STEP.counting, CLONE_STEP.receiving, CLONE_STEP.resolving, CLONE_STEP.checkingOut]);

/** What a step is called in the list of steps, and above the bar. */
export const STEP_LABEL = Object.freeze({
  [CLONE_STEP.counting]: 'Counting', [CLONE_STEP.receiving]: 'Receiving', [CLONE_STEP.resolving]: 'Resolving', [CLONE_STEP.checkingOut]: 'Checking out',
});
export const STEP_TITLE = Object.freeze({
  [CLONE_STEP.counting]: 'Counting objects', [CLONE_STEP.receiving]: 'Receiving objects', [CLONE_STEP.resolving]: 'Resolving deltas', [CLONE_STEP.checkingOut]: 'Checking out files',
});

/** git's words for each step ("remote: " before the server's). */
const STEP_WORDS = Object.freeze([
  [/^Enumerating objects|^Counting objects|^Compressing objects/, CLONE_STEP.counting],
  [/^Receiving objects/, CLONE_STEP.receiving],
  [/^Resolving deltas/, CLONE_STEP.resolving],
  [/^Updating files|^Checking out files/, CLONE_STEP.checkingOut],
]);
const REMOTE = /^remote:\s*/;
const PERCENT = /:\s+(\d{1,3})%/;
/** "212.00 MiB | 8.20 MiB/s" after Receiving's count. */
const AMOUNT = /,\s*([\d.]+\s*[KMGT]?i?B)\s*\|\s*([\d.]+\s*[KMGT]?i?B\/s)/;

/** Where each step starts in the whole clone, in percent: receiving takes most of the time. */
const STEP_START = Object.freeze({ [CLONE_STEP.counting]: 0, [CLONE_STEP.receiving]: 5, [CLONE_STEP.resolving]: 85, [CLONE_STEP.checkingOut]: 95 });
const ALL = 100;

/**
 * A step, how far it got, and how much came and how fast (Receiving only).
 * @typedef {{ step: string, percent: number, amount: string | null, speed: string | null }} CloneProgress
 */

/**
 * What a line of git's progress says; null for any other line.
 * @param {string} line
 * @returns {CloneProgress | null}
 */
export function parseProgress(line) {
  const text = line.trim().replace(REMOTE, '');
  const step = STEP_WORDS.find(([words]) => /** @type {RegExp} */ (words).test(text))?.[1];
  if (!step) return null;
  const amount = AMOUNT.exec(text);
  return { step: /** @type {string} */ (step), percent: Math.min(ALL, Number(PERCENT.exec(text)?.[1] ?? 0)), amount: amount?.[1] ?? null, speed: amount?.[2] ?? null };
}

/**
 * How far the whole clone is, in percent: the steps before this one done, and this one's share of its own.
 * @param {CloneProgress | null} progress
 */
export function overallPercent(progress) {
  if (!progress) return 0;
  const index = CLONE_STEPS.indexOf(progress.step);
  const start = STEP_START[/** @type {keyof typeof STEP_START} */ (progress.step)];
  const end = index + 1 < CLONE_STEPS.length ? STEP_START[/** @type {keyof typeof STEP_START} */ (CLONE_STEPS[index + 1])] : ALL;
  return Math.round(start + (end - start) * progress.percent / ALL);
}

/** "Cloning into 'shop'..." (git's first line), with the folder's name. */
const CLONING_INTO = /^Cloning into '(.+?)'\.\.\./;

/**
 * The folder a clone goes into, from its first line of progress; null for any other line.
 * @param {string} line
 */
export function cloningInto(line) {
  const folder = CLONING_INTO.exec(line.trim())?.[1];
  return folder ? folder.split(/[\\/]/).filter(Boolean).pop() ?? null : null;
}

/** "git clone", alone or after "&&", ";" or "|" (cd somewhere first). */
const GIT_CLONE = /(?:^|[;&|]\s*)git(?:\.exe)?\s+clone(?=\s|$)(.*)$/;
/** clone's options that take the next word as their value. */
const TAKES_VALUE = new Set(['-b', '--branch', '-o', '--origin', '-c', '--config', '-u', '--upload-pack', '-j', '--jobs',
  '--depth', '--reference', '--reference-if-able', '--separate-git-dir', '--template', '--shallow-since', '--shallow-exclude', '--filter', '--bundle-uri']);
/** Where the command after the clone starts. */
const NEXT_COMMAND = /\s*(?:&&|\|\||[;|]).*$/;

/**
 * The name of the repository a command line clones, or null when it doesn't run git clone: the folder named after
 * the address, else the address's own name.
 * @param {string} command
 */
export function clonedName(command) {
  const rest = GIT_CLONE.exec(command.trim())?.[1];
  if (rest === undefined) return null;
  const words = rest.replace(NEXT_COMMAND, '').trim().split(/\s+/).filter(Boolean).map(w => w.replace(/^["']|["']$/g, ''));
  /** @type {string[]} */
  const plain = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i] === '--') { plain.push(...words.slice(i + 1)); break; }
    if (words[i].startsWith('-')) { if (TAKES_VALUE.has(words[i])) i++; continue; }
    plain.push(words[i]);
  }
  const [url, folder] = plain;
  return url ? (folder ? folder.split(/[\\/]/).filter(Boolean).pop() ?? null : repoName(url)) || null : null;
}
