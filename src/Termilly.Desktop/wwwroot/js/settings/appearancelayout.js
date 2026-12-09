// @ts-check
// Settings › Appearance › Layout: Normal or Minimal, terminal names in Minimal, how workspaces look in the sidebar and dock,
// the Files panel's icons, how menus mark the chosen item, and on Linux the windowing system.

import { sys, SYSTEM_NAME } from '../host.js';
import { ICONS } from '../ui.js';
import { row, seg, toggle, group } from './controls.js';
import { SECTION } from './page.js';
import { SETTING_VALUES } from '../constants.js';
import { LAYOUT_SETTING } from '../panebar.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { layout, paneNames, menuPick, tabMark, minimalButtons, fileIcons, sidebarMark, workspaceMark } = SETTING_VALUES;

/** Linux, not macOS (the same build, and the same page's 'linux'). */
const onLinux = sys.name === SYSTEM_NAME.linux && !/Mac/.test(navigator.platform);

/** @type {import('./page.js').Section} */
const LAYOUT = {
  id: SECTION.appearanceLayout,
  label: 'Layout', tab: 'Layout', parent: SECTION.appearance, icon: ICONS.appearance,
  html: () => group('Layout',
    row('Layout', 'Minimal: a thin strip, no sidebar.',
      seg(LAYOUT_SETTING, [[layout.normal, 'Normal'], [layout.minimal, 'Minimal']]), { keywords: 'minimal compact clean dock sidebar title bar toolbar' })
    + row('Minimal’s buttons', 'In the strip, or in a floating dock. You can also right-click a button.',
      seg('interface.minimalButtons', [[minimalButtons.strip, 'In the strip'], [minimalButtons.dock, 'In a floating dock']]), { keywords: 'minimal dock strip toolbar buttons floating title bar' })
    + row('Quick bar in Minimal', 'Its buttons in the strip, after the workspace.', toggle('interface.minimalQuickBar'), { keywords: 'quick bar shortcuts minimal strip' })
    + row('Terminal names', 'In Minimal: always, or when the mouse is near a terminal’s top.',
      seg('interface.paneNames', [[paneNames.line, 'Line'], [paneNames.hover, 'On hover']]), { keywords: 'header name bar hover line minimal' })
    + row('Tabbed terminals', 'How terminals in tabs mark the one on screen.',
      seg('interface.tabMark', [[tabMark.line, 'Line'], [tabMark.outline, 'Outline'], [tabMark.joined, 'Joined'], [tabMark.soft, 'Soft']]), { keywords: 'tab tabs shown active selected accent line outline border joined soft' }))
    + group('Workspaces',
      row('Colour dots', 'Each workspace’s colour, in the sidebar, menus and dock.', toggle('interface.workspaceDots'), { keywords: 'workspace color colour dot square sidebar dock minimal' })
      + row('Colour names', 'Each workspace’s name in its colour, in the sidebar.', toggle('interface.workspaceNameColors'), { keywords: 'workspace color colour name text sidebar' })
      + row('Tree lines', 'The line in the sidebar from a workspace to its terminals.', toggle('interface.treeLines'), { keywords: 'workspace tree line vertical sidebar terminals' })
      + row('Highlight', 'How the sidebar marks the terminal you’re in.',
        seg('interface.sidebarMark', [[sidebarMark.terminal, 'Terminal'], [sidebarMark.row, 'Full row'], [sidebarMark.block, 'Block'], [sidebarMark.bar, 'Bar']]), { keywords: 'workspace terminal active selected current focused highlight accent background sidebar bar block row' })
      + row('Workspace highlight', 'How the sidebar marks the open workspace.',
        seg('interface.workspaceMark', [[workspaceMark.soft, 'Softer mark'], [workspaceMark.name, 'Accent colour'], [workspaceMark.normal, 'Normal']]), { keywords: 'workspace active selected current open highlight accent soft name color colour normal plain bold sidebar' }))
    + group('Files',
      row('File icons', 'Quiet: grey, with text files in the accent colour.',
        seg('interface.fileIcons', [[fileIcons.line, 'Line'], [fileIcons.quiet, 'Quiet']]), { keywords: 'file folder icons colour color grey gray quiet line files panel' }))
    + group('Menus',
      row('Chosen item', 'How a list marks the item you’re on.',
        seg('interface.menuPick', [[menuPick.check, 'Checkbox'], [menuPick.soft, 'Soft'], [menuPick.solid, 'Solid']]), { keywords: 'menu dropdown selected chosen current tick check highlight accent background' }))
    // Linux only (not macOS, which runs the same build): Wayland lets no app place its windows.
    + (onLinux ? group('Windows',
      row('Windowing system', 'On: X11, windows open where dropped. Off: Wayland, sharper text.',
        toggle('interface.runAsX11'), { keywords: 'x11 xwayland wayland window place drop detach position' })) : ''),
};

export default LAYOUT;
