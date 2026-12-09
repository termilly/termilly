// @ts-check
// Settings › Actions: the web pages and programs Termilly can start (js/actions.js runs them), and editing them:
// a name, what to open, a program's arguments, the keys that run it and whether it's on the right-click menu. They're in a
// list, the picked one's form beside it (actionshtml.js). Edits and new actions wait for Save, also while another action is
// picked; closing Settings with some waiting asks whether to save them. Removing is at once.

import { state, GROUPS } from '../store.js';
import { ICONS } from '../ui.js';
import { updateSettings } from '../preferences.js';
import { send, onHost } from '../host.js';
import { PAGE, HOST } from '../protocol.js';
import { confirmDialog, noticeDialog, saveDialog, SAVE_ANSWER } from '../dialogs.js';
import { targetOf } from '../dom.js';
import { chordProblem } from '../actions.js';
import { cursorAfterKey } from '../listcursor.js';
import { captureKeys as waitForKeys } from './keys.js';
import { actionsHtml, isOn, isWeb, keysLabel } from './actionshtml.js';
import { SECTION, redraw, body, addCloseCheck } from './page.js';

/** What a new action is, until the user types one. */
const NEW_ACTION = { name: 'New action', target: 'https://', menu: false };
/** The form's parts, found again in the page. */
const NAME_FIELD = '[data-act-field="name"]';
const KEYS_BUTTON = '[data-act-keys]';
const PICKED = '[data-act-pick][aria-selected="true"]';
/** The boxes a variable can go in: the address, and a program's arguments. */
const VARIABLE_BOXES = '.act-form .field.mono';

/** The actions as saved. */
const saved = () => state.settings.commands.actions ?? [];
/** Changes not saved yet, by action id: only the fields that differ from what's saved. */
/** @type {Map<string, Partial<ActionSetting>>} */
const drafts = new Map();
/** Actions added and not saved yet, in the order they were added. */
/** @type {Map<string, ActionSetting>} */
const added = new Map();

/** The picked action's id; the first one is picked when it's gone. @type {string | null} */
let pickedId = null;
/** The box a variable goes in: the one typed in last. @type {HTMLInputElement | null} */
let typedIn = null;

/** The actions as shown: the saved ones with their changes, then the new ones. */
const shown = () => [...saved().map(a => ({ ...a, ...drafts.get(a.id) })), ...added.values()];
/** @param {string} id */
const unsaved = id => added.has(id) || drafts.has(id);

/** Redraws the page, with the keyboard on one of its parts. @param {string} selector */
function redrawOn(selector) {
  typedIn = null;
  redraw();
  /** @type {HTMLElement | null} */ (body.querySelector(selector))?.focus();
}

/**
 * Whether a field's value is the same as saved, reading a missing value as the field's default.
 * @param {string} key
 * @param {unknown} a
 * @param {unknown} b
 */
function same(key, a, b) {
  if (key === 'enabled') return (a !== false) === (b !== false);
  if (key === 'menu') return !!a === !!b;
  return (a || '') === (b || '');
}

/**
 * A new action has only some of the fields; the host fills in the rest.
 * @param {Partial<ActionSetting>[]} list
 */
function saveActions(list) {
  updateSettings(GROUPS.commands, { actions: list });
}

/**
 * Changes an action, waiting for Save: while it differs from what's saved, the form has Save and Cancel and the list a dot.
 * @param {string} id
 * @param {Partial<ActionSetting>} patch
 */
function edit(id, patch) {
  const fresh = added.get(id);
  if (fresh) added.set(id, { ...fresh, ...patch });
  else {
    const base = /** @type {Record<string, unknown>} */ (saved().find(a => a.id === id) ?? {});
    const next = /** @type {Record<string, unknown>} */ ({ ...drafts.get(id), ...patch });
    for (const key of Object.keys(next)) if (same(key, next[key], base[key])) delete next[key];
    if (Object.keys(next).length) drafts.set(id, next);
    else drafts.delete(id);
  }
  body.querySelector(`[data-act-pick="${CSS.escape(id)}"]`)?.classList.toggle('unsaved', unsaved(id));
  const waiting = /** @type {HTMLElement | null} */ (body.querySelector('[data-act-waiting]'));
  if (waiting) waiting.hidden = !unsaved(id);
}

/** @param {string} id */
function saveOne(id) {
  const fresh = added.get(id);
  if (fresh) saveActions([...saved(), fresh]);
  else saveActions(saved().map(a => (a.id === id ? { ...a, ...drafts.get(id) } : a)));
  added.delete(id);
  drafts.delete(id);
}

/** Saves every change and new action at once. */
function saveAll() {
  saveActions([...saved().map(a => ({ ...a, ...drafts.get(a.id) })), ...added.values()]);
  drafts.clear();
  added.clear();
}

onHost(HOST.actionDefaults, m => {
  pickedId = null;
  saveActions(m.actions);
  redraw();
});

// Closing Settings with changes waiting: save them, drop them, or stay.
addCloseCheck(async () => {
  if (!drafts.size && !added.size) return true;
  const count = drafts.size + added.size;
  const answer = await saveDialog({
    title: 'Save your changes to actions?',
    body: `${count === 1 ? 'One action has' : `${count} actions have`} changes that aren’t saved.`,
  });
  if (answer === SAVE_ANSWER.save) saveAll();
  else if (answer === SAVE_ANSWER.discard) {
    drafts.clear();
    added.clear();
  }
  return answer !== null;
});

/** @type {import('./page.js').Section} */
const ACTIONS = {
  id: SECTION.actions,
  label: 'Actions', icon: ICONS.action,
  // Above the list, outside what scrolls: Add on the left, Restore on the right.
  tools: () => `<button class="btn small" data-action="addAction">${ICONS.plus}<span>Add action</span></button>
    <button class="btn small" data-action="resetActions">Restore Termilly’s actions</button>`,
  html: () => {
    const list = shown();
    return actionsHtml(list, list.find(a => a.id === pickedId) ?? list[0], unsaved);
  },
  actions: {
    addAction: () => {
      const id = `act${Date.now().toString(36)}`;
      added.set(id, /** @type {ActionSetting} */ ({ id, enabled: true, ...NEW_ACTION }));
      pickedId = id;
      redrawOn(NAME_FIELD);
      /** @type {HTMLInputElement | null} */ (body.querySelector(NAME_FIELD))?.select(); // ready to type over
    },
    resetActions: async () => {
      if (!await confirmDialog({ title: 'Restore Termilly’s actions?', body: 'Your own actions and changes are replaced by the ones Termilly starts with.', confirm: 'Restore' })) return;
      drafts.clear();
      added.clear();
      send(PAGE.actionDefaults); // the host has them, and answers below
    },
  },
  click: actionClick,
  key: listKey,
  input: e => {
    const field = /** @type {HTMLInputElement | null} */ (targetOf(e).closest('[data-act-field]'));
    const id = field?.closest('[data-act]')?.getAttribute('data-act');
    if (field && id) typed(id, field);
  },
};

/**
 * What's typed in a box: the action takes it, waiting for Save. The list shows the name as it's typed.
 * @param {string} id
 * @param {HTMLInputElement} field
 */
function typed(id, field) {
  edit(id, { [/** @type {string} */ (field.dataset.actField)]: field.value });
  if (field.matches(NAME_FIELD)) {
    const name = body.querySelector(`${PICKED} .act-name`);
    if (name) name.textContent = field.value;
  }
  if (!field.matches('[data-act-field="target"]')) return;
  const args = /** @type {HTMLElement | null} */ (body.querySelector('[data-act-args]'));
  if (args) args.hidden = isWeb(field.value);
}

body.addEventListener('focusin', e => {
  if (targetOf(e).matches(VARIABLE_BOXES)) typedIn = /** @type {HTMLInputElement} */ (e.target);
});

/**
 * Puts a variable at the cursor of the box typed in last, or at the end of the arguments (a web page's address).
 * @param {string} id
 * @param {string} variable
 */
function addVariable(id, variable) {
  const boxes = /** @type {HTMLInputElement[]} */ ([...body.querySelectorAll(VARIABLE_BOXES)]).filter(box => !box.closest('[hidden]'));
  const last = boxes[boxes.length - 1];
  const box = typedIn && boxes.includes(typedIn) ? typedIn : last;
  if (!box) return;
  const end = box.value.length;
  const [from, to] = box === typedIn ? [box.selectionStart ?? end, box.selectionEnd ?? end] : [end, end];
  box.setRangeText(variable, from, to, 'end');
  box.focus();
  typed(id, box);
}

/**
 * Shows an action's form beside the list.
 * @param {string} id
 */
function pick(id) {
  pickedId = id;
  redrawOn(PICKED);
}

/**
 * Up and Down in the list pick the action before or after.
 * @param {KeyboardEvent} e
 */
function listKey(e) {
  const id = /** @type {HTMLElement | null} */ (targetOf(e).closest?.('[data-act-pick]'))?.dataset.actPick;
  const list = shown();
  const at = list.findIndex(a => a.id === id);
  const next = at < 0 ? null : cursorAfterKey(at, list.length, e.key);
  if (next === null) return false;
  pick(list[next].id);
  return true;
}

/**
 * Takes an action out of the list and picks the one after it, or the one before when it was the last.
 * @param {string} id
 * @param {() => void} takeOut
 */
function leave(id, takeOut) {
  const list = shown();
  const at = list.findIndex(a => a.id === id);
  takeOut();
  pickedId = (list[at + 1] ?? list[at - 1])?.id ?? null;
}

/**
 * Removes an action: a saved one at once, a new one before it's saved.
 * @param {string} id
 */
const remove = id => leave(id, () => {
  drafts.delete(id);
  if (!added.delete(id)) saveActions(saved().filter(a => a.id !== id));
});

/**
 * Drops an action's changes; a new one goes.
 * @param {string} id
 */
function cancel(id) {
  if (added.has(id)) leave(id, () => added.delete(id));
  else drafts.delete(id);
}

/**
 * A click on an action in the list, or on its form's variables, switches, keys (Ctrl+click removes them), Remove, Cancel or
 * Save; true when it was one.
 * @param {MouseEvent} e
 */
function actionClick(e) {
  const at = (/** @type {string} */ selector) => /** @type {HTMLElement | null} */ (targetOf(e).closest(selector));
  const item = at('[data-act-pick]')?.dataset.actPick;
  if (item) {
    pick(item);
    return true;
  }
  const id = at('[data-act]')?.dataset.act;
  const action = shown().find(a => a.id === id);
  if (!id || !action) return false;
  const variable = at('[data-act-var]')?.dataset.actVar;
  if (variable) addVariable(id, variable);
  else if (at(KEYS_BUTTON) && !e.ctrlKey) captureKeys(/** @type {HTMLButtonElement} */ (at(KEYS_BUTTON)), action);
  else return change(at, id, action);
  return true;
}

/**
 * A click that changes the action and draws the page again, the keyboard on the control clicked or, when that's gone, on the
 * picked action in the list.
 * @param {(selector: string) => HTMLElement | null} at
 * @param {string} id
 * @param {ActionSetting} action
 */
function change(at, id, action) {
  /** @type {Array<[string, () => void, string]>} */
  const controls = [
    ['[data-act-delete]', () => remove(id), PICKED],
    ['[data-act-cancel]', () => cancel(id), PICKED],
    ['[data-act-save]', () => saveOne(id), PICKED],
    ['[data-act-enabled]', () => edit(id, { enabled: !isOn(action) }), '[data-act-enabled]'],
    ['[data-act-menu]', () => edit(id, { menu: !action.menu }), '[data-act-menu]'],
    [KEYS_BUTTON, () => edit(id, { shortcut: null }), KEYS_BUTTON],
  ];
  const control = controls.find(([selector]) => at(selector));
  if (!control) return false;
  const [, act, next] = control;
  act();
  redrawOn(next);
  return true;
}

/**
 * Whose changes not saved yet have these keys, as text; '' when nobody's.
 * @param {string} chord
 * @param {string} except the action they're for
 */
function waitingFor(chord, except) {
  const other = shown().find(a => a.id !== except && isOn(a) && a.shortcut === chord);
  return other ? `“${other.name}” already uses these keys.` : '';
}

/**
 * Waits for the keys that will run the action: Esc or leaving the button keeps the old ones, Backspace or Delete
 * removes them. Taken before anything else sees them, so Termilly's own shortcuts don't run meanwhile.
 * @param {HTMLButtonElement} button
 * @param {ActionSetting} action
 */
function captureKeys(button, action) {
  const set = (/** @type {string | null} */ shortcut) => {
    edit(action.id, { shortcut });
    redrawOn(KEYS_BUTTON);
  };
  button.focus(); // a click doesn't on a Mac, and leaving the button is what stops the wait
  waitForKeys(button, {
    // Not drawn again: the click that left the button may be on its way to another control.
    cancelled: () => { button.innerHTML = keysLabel(action); },
    cleared: () => set(null),
    chosen: chord => {
      const problem = chordProblem(chord, action.id) || waitingFor(chord, action.id);
      if (problem) noticeDialog({ title: 'Choose other keys', body: problem }).then(() => redrawOn(KEYS_BUTTON));
      else set(chord);
    },
  });
}

export default ACTIONS;
