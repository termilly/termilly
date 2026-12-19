// @ts-check
// The check a new team run starts with (js/teamstart.js): the host offers the one typed for the repository last, else what
// the project's files suggest. It's in its field before Start, and one you type or clear yourself is never replaced.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { form } from './teamstartform.js';

/** How long the folder is left alone before its check is asked for, while it's typed (ms). */
const TYPING_MS = 400;
/** The longest Start waits for the host's answer (ms): a start is never held by it. */
const ANSWER_MS = 3000;
/** The draft and folder last asked for: drawing the page again asks nothing. */
let asked = '';

/** @param {number} ms */
const pause = ms => new Promise(done => { setTimeout(done, ms); });

/**
 * Asks for the folder's check and puts it in the form; Start waits for the answer. One that comes after the form moved on
 * (another goal, another folder, a check typed meanwhile) is dropped.
 * @param {() => void} show puts the form's check in its field
 * @param {{ typing?: boolean }} [how] typing: the folder is being typed
 */
export function offerCheck(show, { typing = false } = {}) {
  const { draft } = form;
  const folder = form.folder.trim();
  const key = `${draft}:${folder}`;
  if (key === asked || form.ownCheck) return;
  asked = key;
  // The last folder's check is never left standing for this one.
  if (form.check) {
    form.check = '';
    show();
  }
  const current = () => key === asked && draft === form.draft && !form.ownCheck;
  form.offering = (async () => {
    if (typing) await pause(TYPING_MS);
    if (!current()) return;
    const answer = folder ? request(PAGE.teamCheckAsk, { folder }) : Promise.resolve(null);
    const taken = answer.then(a => {
      if (!current()) return;
      form.check = a?.check ?? '';
      show();
    });
    await Promise.race([taken, pause(ANSWER_MS)]);
  })();
}

/** You typed the check, or cleared it: it's yours from now on, and the next run in the repository starts with it. @param {string} check */
export function typeCheck(check) {
  if (check === form.check) return;
  Object.assign(form, { check, ownCheck: true, typedCheck: true });
}
