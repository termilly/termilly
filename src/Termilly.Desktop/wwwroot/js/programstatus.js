// @ts-check
// The Program Status Protocol (OSC 7501): a program tells its terminal what it's doing, as key=value pairs. This only reads
// a report; what Termilly makes of it is agentstatus.js's. https://www.superlogical.com/rex/docs/build/program-status

import { textOfBase64 } from './util.js';

/** What a program can say it's doing; clear takes back what it said. */
export const PROGRAM_STATE = Object.freeze({
  idle: 'idle', working: 'working', blocked: 'blocked', done: 'done', error: 'error', clear: 'clear',
});
/** @type {Set<string>} */
const STATES = new Set(Object.values(PROGRAM_STATE));

/** The protocol's limits, in characters: a report over one is left out whole. */
const LIMIT = Object.freeze({ report: 4096, key: 16, message: 2732, title: 256, id: 128, idLevels: 8 });

/** The keys Termilly reads. */
const KEY = Object.freeze({ state: 'state', id: 'id', app: 'app', message: 'msg', title: 'title' });

const PAIR = /^([a-z]+)=([A-Za-z0-9_.,+/=-]*)$/;
const NAME = /^[A-Za-z0-9_.+-]{1,32}$/;
const CONTROL = /[\x00-\x1f\x7f-\x9f]/;
/** Characters that turn the direction of the text around them, which a message shown outside the terminal mustn't. */
const DIRECTION = /[؜‎‏‪-‮⁦-⁩]/g;

/**
 * @typedef {object} ProgramStatus
 * @property {string} state one of PROGRAM_STATE
 * @property {string | null} id which of the program's records it is; null for the program itself
 * @property {string | null} app the program: opencode
 * @property {string | null} message what it's doing or waiting for
 * @property {string | null} title what it calls the session (OpenCode's own name for it)
 */

/** @param {string} id */
const isId = id => id.length <= LIMIT.id && id.split('/').length <= LIMIT.idLevels && id.split('/').every(part => NAME.test(part));

/**
 * A text of a report (base64): null when it isn't one the protocol allows.
 * @param {string} encoded
 * @param {number} limit
 */
function textOf(encoded, limit) {
  const text = encoded.length <= limit ? textOfBase64(encoded) : null;
  return text === null || CONTROL.test(text) ? null : text.replace(DIRECTION, '');
}

/**
 * Reads a report (what follows `7501;`), or null for one to leave out: a question, an unknown state, or a broken rule.
 * @param {string} data
 * @returns {ProgramStatus | null}
 */
export function readProgramStatus(data) {
  if (data.length > LIMIT.report) return null;
  const pairs = data.split(':').map(pair => PAIR.exec(pair.trim())).filter(m => m !== null);
  if (pairs.some(([, key]) => key.length > LIMIT.key)) return null;
  const values = new Map(pairs.map(([, key, value]) => [key, value]));
  const state = values.get(KEY.state) ?? '';
  const id = values.get(KEY.id) ?? null;
  const app = values.get(KEY.app) ?? '';
  const message = textOf(values.get(KEY.message) ?? '', LIMIT.message);
  const title = textOf(values.get(KEY.title) ?? '', LIMIT.title);
  if (!STATES.has(state) || (id !== null && !isId(id)) || message === null || title === null) return null;
  return { state, id, app: NAME.test(app) ? app : null, message: message || null, title: title || null };
}
