// @ts-check
// The kinds of result the search window (js/palette.js) lists, and what each kind's own group is called.

/** In the order their groups are listed. */
export const KIND = Object.freeze({ files: 'files', open: 'open', closed: 'closed', conversations: 'conversations', workspaces: 'workspaces', commands: 'commands', go: 'go', ran: 'ran' });

export const KIND_TITLES = Object.freeze(/** @type {Record<string, string>} */ ({
  [KIND.open]: 'Open terminals', [KIND.closed]: 'Recently closed', [KIND.workspaces]: 'Workspaces', [KIND.commands]: 'Commands', [KIND.go]: 'Go to', [KIND.ran]: 'Commands run',
  [KIND.files]: 'Files, folders and web addresses', [KIND.conversations]: 'Past conversations',
}));
