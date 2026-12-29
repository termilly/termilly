// @ts-check
// A terminal closed by hand: its title bar's button, the keys, the command list, or a phone. A team member's isn't: its
// run would lose the agent in the middle of its task. The run closes it when it's done with it (js/teamterminals.js).

import { closeAsking } from './worktreeclose.js';
import { showToast } from './toasts.js';

/** Why a team member's terminal stays open. */
export const IN_A_RUN = 'A team run is using this terminal, so it stays open.';

/**
 * @param {Tab} tab
 * @param {(text: string) => void} [say] tells the user why it stays
 */
export function closeByHand(tab, say = text => void showToast({ text })) {
  if (tab.team) say(IN_A_RUN);
  else closeAsking(tab);
}
