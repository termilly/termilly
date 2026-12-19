// @ts-check
// Another team to show in Settings › Teams (picked there, or New team from the + menu and the palette): changes to the
// one shown that aren't saved are asked about first, as only one team is kept at a time (js/teamform.js).

import { saveDialog, SAVE_ANSWER } from './dialogs.js';
import { editTeam, losesChanges, editedName, saveShown, saveUnderWay } from './teamform.js';

/**
 * Shows another team, or a new one when there's no id: at once, or once you've said what to do with your changes.
 * @param {string} id
 * @param {() => void} shown runs once it's the team being edited; not when you stay
 * @param {typeof saveDialog} [ask]
 */
export async function switchTeam(id, shown, ask = saveDialog) {
  // Save was just clicked: its answer says whether there's anything left to ask about.
  const underWay = saveUnderWay();
  if (underWay && !await underWay) return;
  if (losesChanges()) {
    const answer = await ask({ title: `Save your changes to ${editedName()}?`, body: 'They’re lost if you don’t save them.' });
    if (answer === null) return;
    // Waited for: a save that fails, or something typed meanwhile, leaves you on the team, with your changes.
    if (answer === SAVE_ANSWER.save && (!await saveShown() || losesChanges())) return;
  }
  editTeam(id);
  shown();
}
