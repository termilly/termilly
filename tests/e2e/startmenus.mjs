// What the start menu tests share (team-start-menus.e2e.mjs, team-start-files.e2e.mjs): right-clicking a row by
// its words, reading the open menu, shooting it in both themes, and reading the start page's draft after a click.
import { until } from './gitsteps.mjs';

export const START = 'Implement with a team';
export const START_FILE = 'Start team run with this file';
export const MENU_ROW = '.context-menu .menu-row';

/** Opens Settings at Teams from the start page. @param {any} app @param {string} page the start page's selector */
export const manageTeams = (app, page) => app.click(`${page} [data-tm-start="manageTeams"]`);

/**
 * Picks a team on the start page, by its name, once it's there.
 * @param {any} app
 * @param {string} page the start page's selector
 * @param {string} name
 */
export async function pickTeam(app, page, name) {
  await until(() => app.eval((t, sel, want) => {
    const chip = t.$$(sel).find(c => c.textContent.trim() === want);
    chip?.click();
    return Boolean(chip);
  }, `${page} [data-tm-start="team"]`, name), `the team ${name}`);
}

/** The same by the team's id. @param {any} app @param {string} page @param {string} id */
export const pickTeamById = (app, page, id) => app.click(`${page} [data-tm-start="team"][data-id="${id}"]`);
const THEMES = ['dark', 'light'];
/** How long a menu's fade takes to finish before it is shot (ms). */
const FADE_MS = 400;

/**
 * The steps, for the app a test file started (read when a step runs, so it may start after this is called).
 * @param {() => any} getApp
 */
export function menuSteps(getApp) {
  return {
    /** Right-clicks the first element matching a selector that has the words, once it shows. @param {string} selector @param {string} text */
    rightClickText: (selector, text) => until(() => getApp().eval((t, sel, want) => {
      const el = t.$$(sel).find(e => e.textContent.includes(want));
      if (!el) return false;
      el.setAttribute('data-e2e-target', '');
      try { t.contextmenu('[data-e2e-target]'); } finally { el.removeAttribute('data-e2e-target'); }
      return true;
    }, selector, text), `${selector} "${text}" to right-click`),

    /** The open menu's rows, in order. */
    rows: () => getApp().eval(t => t.$$('.context-menu:not([hidden]) > .menu-row .menu-label').map(l => l.textContent)),

    /** Shoots the open menu in each theme (the app is left dark). @param {string} name */
    async shoot(name) {
      const app = getApp();
      for (const theme of THEMES) {
        await app.eval((t, value) => { t.$('html').dataset.theme = value; }, theme);
        await new Promise(resolve => setTimeout(resolve, FADE_MS));
        await app.screenshot(`${name}-${theme}`);
      }
      await app.eval(t => { t.$('html').dataset.theme = 'dark'; });
    },

    /** What the start page and its draft hold after a click: the workspace shown and what was added to the goal. */
    startPage: () => getApp().eval(async t => {
      const { state } = await t.import('store.js');
      const form = await t.import('teamstartform.js');
      return { start: state.teamPage?.start ?? null, row: t.$$('#ws-list .run-row.new').length, draft: form.startFormOf(), page: !!t.$('.tm-start') };
    }),

    /** The file names a draft holds. @param {{ draft: { files: string[] } }} page */
    fileNames: page => page.draft.files.map(f => f.split('\\').join('/').split('/').pop()),
  };
}
