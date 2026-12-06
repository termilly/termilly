// @ts-check
// The notification center's own switch for opening itself when an agent needs the user or fails (js/inboxpanel.js
// shows it in the header, js/inboxalert.js acts on it). It lives in the center, where its effect shows, not in Settings.

/** On: an alert opens the center. */
export const OPEN_SETTING = 'notifications.openCenter';
/** The header button's data-inbox action. */
export const AUTO_OPEN_ACTION = 'autoOpen';
const TITLE = 'Show this window automatically when something lands here';

/**
 * The header's switch, pressed while it's on.
 * @param {boolean} on
 * @param {string} icon its picture (js/ui.js's ICONS, which a test can't load)
 */
export const autoOpenButtonHtml = (on, icon) => `<button class="pane-btn np-toggle" data-inbox="${AUTO_OPEN_ACTION}" data-f="${AUTO_OPEN_ACTION}" title="${TITLE}" aria-label="${TITLE}" aria-pressed="${on}">${icon}</button>`;
