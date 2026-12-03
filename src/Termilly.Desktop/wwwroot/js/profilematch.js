// @ts-check
// A shell asked for by id or name, as a layout file or the API may say it ("pwsh", "PowerShell").

/** @typedef {{ id: string, name: string }} NamedProfile */

/**
 * The shell with that id, else the one with that name, case ignored. The id first: "powershell" is Windows PowerShell's
 * id, and also PowerShell 7's name.
 * @template {NamedProfile} P
 * @param {P[]} profiles
 * @param {string} wanted
 * @returns {P | undefined}
 */
export function findProfile(profiles, wanted) {
  const key = wanted.toLowerCase();
  return profiles.find(p => p.id.toLowerCase() === key || p.name.toLowerCase() === key); // as layouts.js and api.js had it
}
