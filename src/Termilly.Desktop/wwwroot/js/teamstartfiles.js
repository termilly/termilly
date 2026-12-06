// @ts-check
// The Markdown files a new team run's start page takes: picked in the system's dialog, or dropped on the page. The host
// answers each with the files it could read and how long they are (Features/StartFiles.cs).

import { PAGE } from './protocol.js';
import { request, requestWithFiles, droppedPaths } from './host.js';
import { markdownOnly, isMarkdown } from './teamstartadd.js';

/** @typedef {{ path: string, lines: number }} StartFile */

/** Asks for a Markdown file in the system's dialog; none when it's cancelled. @returns {Promise<StartFile[]>} */
export const pickMarkdown = () => request(PAGE.startFilesPick).then(m => m.files ?? []);

/**
 * The Markdown files among paths.
 * @param {string[]} paths
 * @returns {Promise<StartFile[]>}
 */
export async function readMarkdown(paths) {
  const markdown = markdownOnly(paths);
  return markdown.length ? (await request(PAGE.startFilesRead, { paths: markdown })).files ?? [] : [];
}

/**
 * The Markdown files among files dropped from a file manager: the host knows the paths of what WebView2 hands over, and
 * on Linux the drop carries them.
 * @param {DataTransfer} dataTransfer
 * @returns {Promise<StartFile[]>}
 */
export async function readDropped(dataTransfer) {
  const own = [...dataTransfer.files].filter(file => isMarkdown(file.name));
  if (own.length) {
    const answer = await requestWithFiles(PAGE.startFilesRead, {}, own);
    if (answer) return answer.files ?? [];
  }
  return readMarkdown(droppedPaths(dataTransfer));
}
