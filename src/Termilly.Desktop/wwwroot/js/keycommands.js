// @ts-check
// What each shortcut of the keymap does, and the terminal it does it to: the one its keys were pressed in. The
// functions it runs are passed in (main.js).

import { state, wsById } from './store.js';
import { focusedTab, isCovered } from './panes.js';
import { KEY_ID } from './keymap.js';

/**
 * Where keys were pressed: the element they went to, or a document (a window with nothing focused).
 * @typedef {EventTarget | null} KeysIn
 */

/**
 * The functions the shortcuts run. Those for a terminal get it, or null when there's none for them.
 * @typedef {object} KeyActions
 * @property {() => unknown} newTerminal
 * @property {(tab: Tab | null) => unknown} closeTerminal
 * @property {(tab: Tab | null) => unknown} renameTerminal
 * @property {() => unknown} splitRight
 * @property {() => unknown} splitDown
 * @property {(tab: Tab | null) => unknown} toggleBroadcast
 * @property {() => unknown} newWorkspace
 * @property {() => unknown} toggleSidebar
 * @property {() => unknown} toggleWorkspaceView
 * @property {() => unknown} nextNeedingMe
 * @property {() => unknown} inbox
 * @property {() => unknown} search
 * @property {() => unknown} commandHistory
 * @property {(tab: Tab | null, direction: number) => unknown} jumpToPrompt
 * @property {() => unknown} goTo
 * @property {() => unknown} settings
 * @property {(tab: Tab | null) => unknown} toggleHints
 * @property {() => unknown} toggleScratch
 * @property {() => unknown} toggleNotepad
 * @property {() => unknown} toggleTodo
 * @property {() => unknown} toggleSchedules
 * @property {() => unknown} toggleClips
 * @property {() => unknown} toggleSnippetPick
 * @property {(tab: Tab | null) => unknown} toggleSuggestions
 * @property {(tab?: Tab) => unknown} toggleFiles
 * @property {(tab: Tab | null) => unknown} openGit
 * @property {(tab: Tab | null) => unknown} selectAll
 * @property {() => boolean} changeShortcutOn whether the change preview's shortcut is on (Settings › Change preview)
 * @property {() => boolean} isPreviewOpen
 * @property {() => unknown} closePreview
 * @property {(tab: Tab | null) => unknown} openAgentChanges
 */

/**
 * The focused terminal, for a command that changes it: none while a page covers it (a team run's), so a shortcut
 * pressed there doesn't close or change a terminal out of sight.
 */
export const terminalInSight = () => (isCovered() ? null : focusedTab());

/** A terminal's pane, and where it names its terminal (js/panes.js createView). */
export const PANE_WITH_TAB = '.pane[data-tab]';

/**
 * The terminal a key was pressed in: the one whose pane holds the keys, wherever it is (a team member's on its run's
 * page or in the run's own window, which its workspace doesn't have in front). Pressed outside any terminal, the
 * active workspace's, unless a page covers it or the key came from another window.
 * @param {KeysIn} keysIn
 * @returns {Tab | null}
 */
export function terminalOfKey(keysIn) {
  const target = /** @type {any} */ (keysIn);
  const pane = /** @type {HTMLElement | null} */ (target?.closest?.(PANE_WITH_TAB) ?? null);
  if (pane) return state.tabs.get(/** @type {string} */ (pane.dataset.tab)) ?? null;
  // The target may be a document (a window with nothing focused), which has no ownerDocument.
  const doc = target?.ownerDocument ?? target;
  return doc === document ? terminalInSight() : null;
}

/**
 * The terminal to show hints in: only one in this window, where the hints read their keys.
 * @param {KeysIn} keysIn
 */
const hintsTerminal = keysIn => {
  const tab = terminalOfKey(keysIn);
  return tab?.view?.body.ownerDocument === document ? tab : null;
};

/**
 * The terminal a key was pressed in, for a shortcut that changes it (closes, renames, broadcasts from it): one of a
 * workspace's own. A team member's belongs to its run, which closes and names it; Scratch has no workspace.
 * @param {KeysIn} keysIn
 */
const terminalToChange = keysIn => {
  const tab = terminalOfKey(keysIn);
  return tab && !tab.team && wsById(tab.wsId) ? tab : null;
};

/**
 * Whether a key was pressed in the terminal its workspace has in front (or outside any), for a shortcut that works
 * beside it: a split beside a team member's would land beside another terminal.
 * @param {KeysIn} keysIn
 */
const keyOnFocused = keysIn => terminalOfKey(keysIn) === focusedTab();

/**
 * Whether there's a terminal that Close and Rename would be for.
 * @param {KeysIn} keysIn
 */
export const canChangeFrom = keysIn => !!terminalToChange(keysIn);

/**
 * Whether there's a terminal that a split would be beside. In an empty workspace there's none, though the split's keys
 * open a terminal there.
 * @param {KeysIn} keysIn
 */
export const canSplitFrom = keysIn => canChangeFrom(keysIn) && keyOnFocused(keysIn);

/**
 * What runs a shortcut of the keymap by its id (keymap.js; its keys are Settings › Keyboard's), given where its keys
 * were pressed. One answering false doesn't apply now, and its keys go on to the shell. A shortcut for a terminal acts
 * on the one the key was pressed in.
 * @param {KeyActions} actions
 * @returns {(id: string, keysIn: KeysIn) => unknown}
 */
export function keyCommands(actions) {
  /** @type {Record<string, (keysIn: KeysIn) => unknown>} */
  const RUN = {
    [KEY_ID.newTerminal]: () => actions.newTerminal(),
    [KEY_ID.closeTerminal]: at => actions.closeTerminal(terminalToChange(at)),
    [KEY_ID.renameTerminal]: at => actions.renameTerminal(terminalToChange(at)),
    [KEY_ID.splitRight]: at => void (keyOnFocused(at) && actions.splitRight()),
    [KEY_ID.splitDown]: at => void (keyOnFocused(at) && actions.splitDown()),
    [KEY_ID.broadcastWorkspace]: at => actions.toggleBroadcast(terminalToChange(at)),
    [KEY_ID.newWorkspace]: () => actions.newWorkspace(),
    [KEY_ID.toggleSidebar]: () => actions.toggleSidebar(),
    [KEY_ID.workspaceView]: () => actions.toggleWorkspaceView(),
    [KEY_ID.nextNeedingMe]: () => actions.nextNeedingMe(),
    [KEY_ID.inbox]: () => actions.inbox(),
    [KEY_ID.search]: () => actions.search(),
    [KEY_ID.commandHistory]: () => actions.commandHistory(),
    [KEY_ID.previousPrompt]: at => actions.jumpToPrompt(terminalOfKey(at), -1),
    [KEY_ID.nextPrompt]: at => actions.jumpToPrompt(terminalOfKey(at), 1),
    [KEY_ID.goTo]: () => actions.goTo(),
    [KEY_ID.settings]: () => actions.settings(),
    [KEY_ID.hints]: at => actions.toggleHints(hintsTerminal(at)),
    [KEY_ID.scratch]: () => actions.toggleScratch(),
    [KEY_ID.notepad]: () => actions.toggleNotepad(),
    [KEY_ID.todo]: () => actions.toggleTodo(),
    [KEY_ID.schedules]: () => actions.toggleSchedules(),
    [KEY_ID.clips]: () => actions.toggleClips(),
    [KEY_ID.snippets]: () => actions.toggleSnippetPick(),
    [KEY_ID.suggestions]: at => actions.toggleSuggestions(terminalOfKey(at)),
    [KEY_ID.files]: at => actions.toggleFiles(terminalOfKey(at) ?? undefined),
    [KEY_ID.git]: at => actions.openGit(terminalOfKey(at)),
    [KEY_ID.selectAll]: at => actions.selectAll(terminalOfKey(at)),
    [KEY_ID.agentChanges]: at => {
      if (!actions.changeShortcutOn()) return false;
      if (actions.isPreviewOpen()) actions.closePreview(); else actions.openAgentChanges(terminalOfKey(at));
      return true;
    },
  };
  return (id, keysIn) => RUN[id]?.(keysIn);
}
