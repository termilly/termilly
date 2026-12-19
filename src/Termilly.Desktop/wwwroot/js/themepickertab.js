// @ts-check
// What a tab of the Quick bar's theme picker is (js/themepicker.js), apart from the picker so its tabs can say so.

/**
 * One of the picker's tabs: its id and name, the Settings section More in Settings opens, its markup and its foot's
 * buttons; mount finds its parts once on the page, opened notes what the picker opened on, shown draws it, click and
 * input take what happens in it (click: true when it was its), key a key pressed in it (true when it took it), enter
 * whether a key pressed in it is the Enter that settles the choice, which closes the picker, settingsChanged
 * follows a setting changed while it shows.
 * @typedef {{ id: string, label: string, section: string, html: string, foot: string, mount: (pane: HTMLElement) => void,
 *   opened: () => void, shown: () => void, click: (target: Element) => boolean, input?: (target: Element) => void,
 *   key?: (e: KeyboardEvent) => boolean, enter?: (e: KeyboardEvent) => boolean, settingsChanged: () => void }} PickerTab
 */

export {};
