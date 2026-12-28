// @ts-check
// Windows paths written the way each shell reads them, for files dropped on a terminal.

import { PROFILE_ICON } from './constants.js';

/**
 * Quotes paths for a shell (a profile's badge: powershell, cmd, bash for Git Bash, wsl), joined by spaces.
 * Git Bash gets /c/dir, WSL /mnt/c/dir; anything else (ssh, custom commands) gets "C:\dir".
 * @param {string[]} paths
 * @param {string} [shell]
 */
export function quotePaths(paths, shell) {
  return paths.map(path => quotePath(path, shell)).join(' ');
}

/**
 * @param {string} path
 * @param {string} [shell]
 */
export function quotePath(path, shell) {
  switch (shell) {
    case PROFILE_ICON.powerShell:
      return powerShellQuoted(path);
    case PROFILE_ICON.bash:
      return single(toPosix(path, ''));
    case PROFILE_ICON.wsl:
      return single(inWsl(path));
    default:
      return `"${path}"`;
  }
}

/**
 * A path in a WSL distribution as Windows reaches it (\\wsl.localhost\Ubuntu\home\me, or \\wsl$\Ubuntu\...), as
 * Linux has it (/home/me); null for any other path.
 * @param {string} path
 */
export function wslLinuxPath(path) {
  const m = /^\\\\wsl(?:\.localhost|\$)\\[^\\]+((?:\\.*)?)$/i.exec(path);
  return m ? m[1].replace(/\\/g, '/').replace(/(?<=.)\/$/, '') || '/' : null;
}

/** A path on this computer as a shell in WSL reaches it: its own (/home/me), or a drive's (/mnt/c/dir). @param {string} path */
export const inWsl = path => wslLinuxPath(path) ?? toPosix(path, '/mnt');

/**
 * C:\dir\file → <prefix>/c/dir/file; other paths (\\server\share) only get forward slashes.
 * @param {string} path
 * @param {string} prefix
 */
function toPosix(path, prefix) {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(path);
  return m ? `${prefix}/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}` : path.replace(/\\/g, '/');
}

/**
 * The characters PowerShell reads as a single quote: the plain one and the four curly ones (a word processor's, or an
 * agent's prose). Any of them ends a single-quoted string, so each is doubled inside one.
 */
const POWERSHELL_QUOTES = /[\u0027\u2018\u2019\u201A\u201B]/g;

/** A word as one single-quoted PowerShell argument. @param {string} text */
const powerShellQuoted = text => `'${text.replace(POWERSHELL_QUOTES, quote => quote + quote)}'`;

/** @param {string} text */
const single = text => `'${text.replace(/'/g, `'\\''`)}'`;

/**
 * A command line from separate words (termilly open -- claude "a prompt"), each quoted for the shell that will read
 * it, so a word with spaces, brackets or quotes stays one argument. Plain words (claude, npm, a path) stay as they are.
 * @param {unknown[]} words
 * @param {string} [shell]
 */
export function commandLine(words, shell) {
  return words.map(word => quoteArg(String(word), shell)).join(' ');
}

/**
 * A command with a variable set for it, as its shell says that; the command alone for a shell that isn't known.
 * @param {string} name
 * @param {string} value
 * @param {string} command
 * @param {string} [shell]
 */
export function withVariable(name, value, command, shell) {
  switch (shell) {
    case PROFILE_ICON.powerShell:
    case PROFILE_ICON.pwsh:
      return `$env:${name}=${powerShellQuoted(value)}; ${command}`;
    case PROFILE_ICON.cmd:
      return `set "${name}=${value}" & ${command}`;
    case PROFILE_ICON.bash:
    case PROFILE_ICON.wsl:
    case PROFILE_ICON.ssh:
      return `${name}=${quoteArg(value, shell)} ${command}`;
    default:
      return command;
  }
}

/**
 * @param {string} word
 * @param {string} [shell]
 */
export function quoteArg(word, shell) {
  if (/^[\w@%+=:,./\\-]+$/.test(word)) return word;
  switch (shell) {
    case PROFILE_ICON.powerShell:
      return powerShellQuoted(word);
    case PROFILE_ICON.bash:
    case PROFILE_ICON.wsl:
    case PROFILE_ICON.ssh:
      return single(word);
    default:
      // cmd and the rest: double quotes, with a quote inside (and the backslashes before it) escaped the way
      // Windows programs read their command line.
      return `"${word.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
  }
}
