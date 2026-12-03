// @ts-check
// Settings › Appearance › Layout: Normal or Minimal, terminal names in Minimal, how round corners are, how workspaces
// look in the sidebar and dock, how menus mark the chosen item, and on Linux the windowing system.

import { sys, SYSTEM_NAME } from '../host.js';
import { ICONS } from '../ui.js';
import { row, seg, toggle, group, stepper } from './controls.js';
import { SECTION } from './page.js';
import { SETTING_VALUES } from '../constants.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { layout, paneNames, menuPick, tabMark, cornerRadius } = SETTING_VALUES;

/** Linux, not macOS (the same build, and the same page's 'linux'). */
const onLinux = sys.name === SYSTEM_NAME.linux && !/Mac/.test(navigator.platform);

/** @type {import('./page.js').Section} */
const LAYOUT = {
  id: SECTION.appearanceLayout,
  label: 'Layout', tab: 'Layout', parent: SECTION.appearance, icon: ICONS.appearance,
  html: () => group('Layout',
    row('Layout', 'Minimal: a thin strip and a floating dock, and the terminals take the rest. Right-click the dock to move or hide it.',
      seg('interface.layout', [[layout.normal, 'Normal'], [layout.minimal, 'Minimal']]), { keywords: 'minimal compact clean dock sidebar title bar toolbar' })
    + row('Terminal names', 'In Minimal: on a line over each terminal, or on a bar when the mouse is near its top. Right-click either to pick what it shows.',
      seg('interface.paneNames', [[paneNames.line, 'Line'], [paneNames.hover, 'On hover']]), { keywords: 'header name bar hover line minimal' })
    + row('Tabbed terminals', 'How terminals in tabs mark the one on screen.',
      seg('interface.tabMark', [[tabMark.line, 'Line'], [tabMark.outline, 'Outline'], [tabMark.joined, 'Joined'], [tabMark.soft, 'Soft']]), { keywords: 'tab tabs shown active selected accent line outline border joined soft' })
    + row('Corner radius', 'How round corners are across the app. 0% is square.',
      stepper('interface.cornerRadius', cornerRadius, '%', 'Corner radius'), { keywords: 'corner corners radius round rounded square sharp border' }))
    + group('Workspaces',
      row('Colour dots', 'Each workspace’s colour: in the sidebar, the title bar, menus and the Minimal dock.', toggle('interface.workspaceDots'), { keywords: 'workspace color colour dot square sidebar dock minimal' })
      + row('Tree lines', 'The line in the sidebar from a workspace to its terminals.', toggle('interface.treeLines'), { keywords: 'workspace tree line vertical sidebar terminals' }))
    + group('Menus',
      row('Chosen item', 'How a list that picks one, like a dropdown or the workspace list, marks the one you’re on.',
        seg('interface.menuPick', [[menuPick.check, 'Checkbox'], [menuPick.soft, 'Soft'], [menuPick.solid, 'Solid']]), { keywords: 'menu dropdown selected chosen current tick check highlight accent background' }))
    // Linux only (not macOS, which runs the same build): Wayland lets no app place its windows.
    + (onLinux ? group('Windows',
      row('Windowing system', 'On (X11): windows open where dropped, softer text when scaled. Off (Wayland): sharp text, the desktop places windows.',
        toggle('interface.runAsX11'), { keywords: 'x11 xwayland wayland window place drop detach position' })) : ''),
};

export default LAYOUT;
