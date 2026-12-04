// @ts-check
// The notification center's dialogs (js/inboxpanel.js). Preview: why a terminal needs the user, in the Compact view's
// preview dialog (js/compactpreview.js), the question its agent waits on as Compact reads it (the whole command, the
// diff, the plan, with its choices to pick), else what its screen shows now. And a finished agent's last reply.

import { runningAgent, tabTitle } from './store.js';
import { menuOf, pick } from './compact.js';
import { menuKey } from './compactcard.js';
import { showPreview } from './compactpreview.js';
import { screenRows } from './compactdrawer.js';
import { agentKind } from './agentkinds.js';
import { AGENT_STATE } from './constants.js';
import { modal } from './dialogs.js';
import { finishedHtml, FINISHED_DIALOG } from './inboxfinished.js';

/** The finished dialog's Close button. */
const CLOSE_BUTTON = '[data-cancel]';

/**
 * What the terminal's screen shows, without the blank rows around it; else what the note said.
 * @param {Tab} tab
 * @param {string} detail
 */
function screenText(tab, detail) {
  const rows = tab.view?.term ? screenRows(tab.view.term) : [];
  const first = rows.findIndex(row => row.trim());
  return first < 0 ? [detail] : rows.slice(first, rows.findLastIndex(row => row.trim()) + 1);
}

/**
 * Shows why the terminal needs the user. A choice picked in the preview is pressed only while the agent still waits
 * on that very question (pick checks it again).
 * @param {Tab} tab
 * @param {string} detail what its note says, when the screen has nothing to show
 */
export function previewWaiting(tab, detail) {
  const asked = tab.agent?.state === AGENT_STATE.needsInput ? menuOf(tab) : null;
  /** @type {import('./compactcard.js').Menu} */
  const menu = asked ?? { title: detail, context: [], choices: [], whole: null, prompt: screenText(tab, detail) };
  const agent = runningAgent(tab);
  const shown = menuKey(menu);
  // Only for the question it was opened on: a newer one can look the same, and pick can't tell them apart. Not the
  // report itself: the agent reports again while it asks (Claude Code's Notification), and the question stays.
  const askedAt = tab.agent?.askedAt;
  showPreview(menu, agent ? agentKind(agent).short : tabTitle(tab), key => {
    if (askedAt && tab.agent?.askedAt === askedAt) pick(tab, key, shown);
  });
}

/**
 * Shows a finished agent's last reply (js/inboxfinished.js); go, when given, takes the user to its terminal.
 * @param {import('./inbox.js').Note} note
 * @param {(() => void) | null} go
 */
export function showFinished(note, go) {
  modal(FINISHED_DIALOG, finishedHtml(note.name ?? '', note.detail, !!go), (dialog, close) => {
    const goThere = () => {
      close(null);
      go?.();
    };
    // Enter does what the focused button says: Close when Close has the focus, else Go to terminal.
    const onClose = () => dialog.ownerDocument.activeElement?.matches(CLOSE_BUTTON);
    return { submit: () => (onClose() ? close(null) : goThere()), ok: goThere };
  });
}
