// @ts-check
// What a terminal opened in Agentic said and made (js/agenticthread.js): its prompts, the replies and its commits, from
// its agent's own files, and the files those commits changed, from git. Read only while it's open.

import { request } from './host.js';
import { PAGE } from './protocol.js';
import { latestReads } from './latestreads.js';
import { changedFiles } from './closedpreview.js';

/** @typedef {import('./latestreads.js').Standing & { repo: string | null }} Talk its conversation, and a folder of the repository its commits are in */
/** @typedef {{ steps: import('./closedsteps.js').Step[], total: number }} Said */

const said = latestReads(async (/** @type {Talk} */ { of }) => /** @type {Said | null} */ ((await request(PAGE.conversationsStepsread, { of, talk: true })).found ?? null));
const made = latestReads(async (/** @type {Talk} */ { of, repo }) => {
  const { found } = await request(PAGE.conversationsPreviewread, { of, repo });
  return changedFiles(found?.commits ?? []);
});

/** Undefined while it's read, null when the conversation isn't on this computer. @param {Talk} talk */
export const saidIn = talk => said.of(talk);
/** The files its commits changed, the most changed first. @param {Talk} talk */
export const filesOf = talk => made.of(talk) ?? [];

/** One that wasn't found is looked for again the next time its terminal is opened. @param {Talk} talk */
export function lookAgain(talk) {
  if (said.of(talk) === null) said.forget(talk.id);
}
