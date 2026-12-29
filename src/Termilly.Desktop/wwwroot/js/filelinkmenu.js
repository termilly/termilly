// @ts-check
// The right-click menu's part for a file or folder, wherever its name shows: in a Chat view's prompt box, in the chat
// and in a terminal's output (js/termclipboard.js).

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { ICONS } from './ui.js';

/**
 * A file or folder a link leads to: its whole path, how it opens where it was clicked, and whether it's on another
 * machine, whose folders this one's file manager can't show.
 * @typedef {{ path: string, folder: boolean, elsewhere: boolean, open: () => void }} LinkedFile
 */

/** @param {string} path */
const nameOf = path => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

/**
 * @param {LinkedFile} file
 * @param {(text: string) => void} copy
 * @returns {import('./popups.js').MenuItem[]}
 */
export function fileLinkItems({ path, folder, elsewhere, open }, copy) {
  return [
    ...(folder ? [] : [{ label: 'Open file', icon: ICONS.file, action: open }]),
    // The file manager shows a file selected in its folder, and opens a folder itself.
    ...(elsewhere ? [] : [{ label: 'Open directory', icon: ICONS.folder, action: () => send(PAGE.openPath, { path }) }]),
    { label: folder ? 'Copy folder name' : 'Copy filename', icon: ICONS.copy, action: () => copy(nameOf(path)) },
    { label: 'Copy full path', icon: ICONS.copy, action: () => copy(path) },
  ];
}
