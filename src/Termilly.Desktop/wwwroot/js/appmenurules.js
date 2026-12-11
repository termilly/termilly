// @ts-check
// The rows of the menu the logo on the window's status bar opens (js/windowbar.js): each opens a page of Termilly's
// in the browser, or does something in the app. No page here, so the list is tested as it is.

import { PRODUCT } from './constants.js';

/** Where a new issue is written, under the repository's address. */
const NEW_ISSUE = 'issues/new';

/** What a row does in the app. */
export const APP_COMMAND = Object.freeze({ settings: 'settings', update: 'update' });

/**
 * @typedef {{ label: string, icon: string, url?: string, command?: string }} AppMenuRow icon: its name in ICONS (ui.js)
 * @type {readonly AppMenuRow[]}
 */
export const APP_MENU = Object.freeze([
  { label: 'Settings', icon: 'settings', command: APP_COMMAND.settings },
  { label: 'Open an issue', icon: 'issue', url: PRODUCT.repositoryUrl + NEW_ISSUE },
  { label: 'Docs', icon: 'book', url: PRODUCT.docsUrl },
  { label: 'Changelog', icon: 'note', url: PRODUCT.changelogUrl },
  { label: 'GitHub', icon: 'github', url: PRODUCT.repositoryUrl },
  { label: 'Discord', icon: 'discord', url: PRODUCT.discordUrl },
  { label: 'Check for an update', icon: 'update', command: APP_COMMAND.update },
]);
