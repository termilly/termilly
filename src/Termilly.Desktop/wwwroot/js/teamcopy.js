// @ts-check
// Saving a built-in team in Settings › Teams (js/teamform.js) never writes over it: your changes become a team of your
// own. One an older version changed in place is yours already (builtIn false), and isn't copied.

/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */

/** What a copy of a built-in team adds to its name. */
const YOURS = '(yours)';
/** The number a taken name gets first. */
const FIRST_NUMBER = 2;

/** What of a team you can change, in one order, so two can be compared. @param {TeamDefinition} t */
const contents = t => JSON.stringify([
  t.name.trim(), t.houseRules ?? '', t.buildersAtOnce, t.costLimit, t.sleepAfterMinutes,
  [t.asks.plan, t.asks.land, t.asks.goal],
  t.members.map(m => [m.role, m.agent, m.model, m.starts, m.instructions ?? null, m.instructions == null ? null : m.defaultVersion ?? null,
    m.specialist ? [m.specialist.name, m.specialist.when ?? '', m.specialist.files ?? [], m.specialist.importedFrom ?? null] : null]),
]);

/** Whether a team is as the other one, apart from its id. @param {TeamDefinition} a @param {TeamDefinition} b */
export const sameTeam = (a, b) => contents(a) === contents(b);

/** The name, numbered when it's taken. @param {string} name @param {string[]} names */
function freeName(name, names) {
  const taken = new Set(names.map(n => n.trim().toLowerCase()));
  let free = name;
  for (let n = FIRST_NUMBER; taken.has(free.toLowerCase()); n++) free = `${name} ${n}`;
  return free;
}

/**
 * Your copy of a changed built-in team: the name you typed, or "<name> (yours)" when you left it.
 * @param {TeamDefinition} edited
 * @param {TeamDefinition} builtIn
 * @param {string[]} names the names taken: the teams there are, and copies still being written
 * @param {string} id
 * @returns {TeamDefinition}
 */
export function copyOfBuiltIn(edited, builtIn, names, id) {
  const typed = edited.name.trim();
  const name = typed && typed !== builtIn.name ? typed : `${builtIn.name} ${YOURS}`;
  return { ...structuredClone(edited), id, name: freeName(name, names), builtIn: false };
}
