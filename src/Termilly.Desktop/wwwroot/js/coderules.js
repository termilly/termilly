// @ts-check
// How a code block of a reply is run (js/coderun.js does it): in which profile, and as what command. One line is typed as
// it is; a longer script goes to a file first, as one with parameters can't be typed at a prompt. Pure.

import { PROFILE_ICON } from './constants.js';
import { SCRIPT_KIND, isOneLine } from './codeblocks.js';

/** @typedef {{ id: string, icon?: string | null }} ProfileLike */
/** @typedef {{ profile: string, file: boolean, folder: string | null }} RunPlan file: the script goes to a file first; folder: the one on the other system it's run in */

/** What a terminal would act on instead of showing: keys, and the start of its control sequences. */
const KEYS = /[\u0000-\u001f\u007f]/;

/** The shells on this computer that read its files as they are, by their profile's icon. @type {Readonly<Record<string, string>>} */
const LOCAL = Object.freeze({
  [PROFILE_ICON.powerShell]: SCRIPT_KIND.powerShell, [PROFILE_ICON.pwsh]: SCRIPT_KIND.powerShell,
  [PROFILE_ICON.cmd]: SCRIPT_KIND.cmd, [PROFILE_ICON.bash]: SCRIPT_KIND.posix,
});
/** Those of another system: a file written here isn't there. @type {readonly string[]} */
const ELSEWHERE = Object.freeze([PROFILE_ICON.wsl, PROFILE_ICON.ssh, PROFILE_ICON.docker, PROFILE_ICON.kubernetes, PROFILE_ICON.serial]);

/**
 * How a block runs beside a chat's terminal, or null when it can't: it's no shell's, or no shell here reads it. An agent
 * on another system runs its commands there, never here.
 * @param {{ shell: string | null, lines: string[] }} block
 * @param {{ own: ProfileLike | undefined, usual: ProfileLike | undefined, all: ProfileLike[] }} profiles own: the chat's
 *   terminal's; usual: the one new terminals get
 * @param {{ remote: boolean, folder: string | null }} where whether the chat's shell is on another system now, and its folder there
 * @returns {RunPlan | null}
 */
export function runPlan(block, { own, usual, all }, { remote, folder }) {
  if (!block.shell) return null;
  const one = isOneLine(block);
  if (one && KEYS.test(block.lines[0].trim())) return null;
  if (own && ELSEWHERE.includes(own.icon ?? '')) return one && folder && block.shell === SCRIPT_KIND.posix ? { profile: own.id, file: false, folder } : null;
  // Its shell went on to another system by itself: a new terminal wouldn't be there.
  if (remote) return null;
  const fits = [own, usual, ...all].find(p => p && LOCAL[p.icon ?? ''] === block.shell);
  return fits ? { profile: fits.id, file: !one, folder: null } : null;
}

/** @param {string} text @param {string} mark what a quote in it becomes */
const quoted = (text, mark) => `'${text.replaceAll("'", mark)}'`;
const POSIX_QUOTE = "'\\''";

/** A command run in a folder of a POSIX system, or not at all when that's gone. @param {string} folder @param {string} command */
export const runsIn = (folder, command) => `cd -- ${quoted(folder, POSIX_QUOTE)} && eval ${quoted(command, POSIX_QUOTE)}`;

/**
 * The command that runs a script's file. PowerShell reads the file and runs its text, as Windows doesn't let it run
 * script files until the user allows them.
 * @param {string} shell one of SCRIPT_KIND
 * @param {string} path
 */
export function runsFile(shell, path) {
  if (shell === SCRIPT_KIND.powerShell) return `& ([scriptblock]::Create([IO.File]::ReadAllText(${quoted(path, "''")})))`;
  if (shell === SCRIPT_KIND.cmd) return `"${path}"`;
  return `bash ${quoted(path.replaceAll('\\', '/'), POSIX_QUOTE)}`;
}
