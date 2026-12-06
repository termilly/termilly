// @ts-check
// The team icon on its own, so a module that only needs the picture (a menu entry) doesn't load all of js/teamviews.js:
// loaded from the Files panel it changes when the team views' own imports run, and the app hung (Files opened with a start page up).

export const TEAM_ICON = '<svg viewBox="0 0 16 16"><circle cx="6" cy="5.5" r="2"/><path d="M2.5 13.5c0-2 1.5-3.5 3.5-3.5s3.5 1.5 3.5 3.5"/><circle cx="11.5" cy="6.5" r="1.5"/><path d="M11 10c1.5 0 2.5 1.3 2.5 3.5"/></svg>';
