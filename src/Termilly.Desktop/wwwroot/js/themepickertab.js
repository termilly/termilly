// @ts-check
// What a tab of the Quick bar's theme picker is (js/themepicker.js), apart from the picker so its tabs can say so.

/**
 * One of the picker's tabs: its id and name, the Settings section More in Settings opens, its markup and its foot's
 * buttons; mount finds its parts once on the page, opened notes what the picker opened on, shown draws it, click and
 * input take what happens in it (click: true when it was its), key a key pressed in it (true when it took it), enter
 * whether a key pressed in it is the Enter that settles the choice, which closes the picker, settingsChanged
 * follows a setting changed while it shows. available: whether it's there now (always, when it doesn't say).
 * @typedef {{ id: string, label: string, section: string, html: string, foot: string, mount: (pane: HTMLElement) => void,
 *   opened: () => void, shown: () => void, click: (target: Element) => boolean, input?: (target: Element) => void,
 *   key?: (e: KeyboardEvent) => boolean, enter?: (e: KeyboardEvent) => boolean, settingsChanged: () => void,
 *   available?: () => boolean }} PickerTab
 */

/** The tabs that are there now. @param {readonly PickerTab[]} tabs */
export const tabsFor = tabs => tabs.filter(t => t.available?.() ?? true);

/**
 * The tab to show: the one last shown, or the first while that one isn't there.
 * @param {readonly PickerTab[]} tabs
 * @param {PickerTab} last
 */
export const tabToShow = (tabs, last) => (tabsFor(tabs).includes(last) ? last : tabs[0]);
