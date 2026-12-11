// @ts-check
// Settings › Appearance › Layout: Normal or Minimal, terminal names in Minimal, how workspaces look in the sidebar and dock,
// the title bar logo and the corners' shape (trials), the Files panel's icons, how menus mark the chosen item, and on Linux the windowing system.

import { sys, SYSTEM_NAME } from '../host.js';
import { ICONS } from '../ui.js';
import { row, toggle, group, seg } from './controls.js';
import { pictureChoice } from './appearancepictures.js';
import { SECTION } from './page.js';
import { SETTING_VALUES } from '../constants.js';
import { LAYOUT_SETTING } from '../panebar.js';
import { CORNERS_CAN_BE_CUT } from '../corners.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { layout, paneNames, menuPick, tabMark, minimalButtons, fileIcons, sidebarMark, workspaceMark, logoColors, logoLetters, corners } = SETTING_VALUES;

/** Linux, not macOS (the same build, and the same page's 'linux'). */
const onLinux = sys.name === SYSTEM_NAME.linux && !/Mac/.test(navigator.platform);

/** @type {import('./page.js').Section} */
const LAYOUT = {
  id: SECTION.appearanceLayout,
  label: 'Layout', tab: 'Layout', parent: SECTION.appearance, icon: ICONS.appearance,
  html: () => group('Layout',
    row('Layout', 'Minimal: a thin strip, no sidebar.',
      pictureChoice(LAYOUT_SETTING, [[layout.normal, 'Normal'], [layout.minimal, 'Minimal']]), { stack: true, keywords: 'minimal compact clean dock sidebar title bar toolbar' })
    + row('Minimal’s buttons', 'In the strip, or in a floating dock. You can also right-click a button.',
      pictureChoice('interface.minimalButtons', [[minimalButtons.strip, 'In the strip'], [minimalButtons.dock, 'In a floating dock']]), { stack: true, keywords: 'minimal dock strip toolbar buttons floating title bar' })
    + row('Quick bar in Minimal', 'Its buttons in the strip, after the workspace.', toggle('interface.minimalQuickBar'), { keywords: 'quick bar shortcuts minimal strip' })
    + row('Terminal names', 'In Minimal: always, or when the mouse is near a terminal’s top.',
      pictureChoice('interface.paneNames', [[paneNames.line, 'Line'], [paneNames.hover, 'On hover']]), { stack: true, keywords: 'header name bar hover line minimal' })
    + row('Tabbed terminals', 'How terminals in tabs mark the one on screen.',
      pictureChoice('interface.tabMark', [[tabMark.line, 'Line'], [tabMark.outline, 'Outline'], [tabMark.joined, 'Joined'], [tabMark.soft, 'Soft']]), { stack: true, keywords: 'tab tabs shown active selected accent line outline border joined soft' }))
    // A trial: once a pair of colours and a letter size are picked, these go.
    + group('Title bar logo',
      row('Colours', 'The square, then the letters, in the theme’s colours.',
        seg('interface.logoColors', [[logoColors.accent, 'Accent'], [logoColors.text, 'Text'], [logoColors.muted, 'Muted'],
          [logoColors.raisedAccent, 'Accent letters'], [logoColors.raisedText, 'Text letters']]), { keywords: 'logo title bar icon colour color square letters accent' })
      + row('Letters', 'How much of the square they fill.',
        seg('interface.logoLetters', [[logoLetters.tight, 'Tight'], [logoLetters.roomy, 'Roomy']]), { keywords: 'logo title bar icon letters size tight roomy' }))
    // A trial: once a shape is picked, this goes. Offered only where the engine can cut a corner.
    + (CORNERS_CAN_BE_CUT ? group('Corners',
      row('Shape', 'Rounded, or cut at the top left and bottom right.',
        seg('interface.corners', [[corners.rounded, 'Rounded'], [corners.cut, 'Cut'], [corners.cutSurfaces, 'Cut panels'],
          [corners.cutSquare, 'Cut panels, square controls']]), { keywords: 'corner corners radius rounded cut bevel square shape' })) : '')
    + group('Workspaces',
      row('Colour dots', 'Each workspace’s colour, in the sidebar, menus and dock.', toggle('interface.workspaceDots'), { keywords: 'workspace color colour dot square sidebar dock minimal' })
      + row('Colour names', 'Each workspace’s name in its colour, in the sidebar.', toggle('interface.workspaceNameColors'), { keywords: 'workspace color colour name text sidebar' })
      + row('Tree lines', 'The line in the sidebar from a workspace to its terminals.', toggle('interface.treeLines'), { keywords: 'workspace tree line vertical sidebar terminals' })
      + row('Highlight', 'How the sidebar marks the terminal you’re in.',
        pictureChoice('interface.sidebarMark', [[sidebarMark.terminal, 'Terminal'], [sidebarMark.row, 'Full row'], [sidebarMark.block, 'Block'], [sidebarMark.bar, 'Bar']]), { stack: true, keywords: 'workspace terminal active selected current focused highlight accent background sidebar bar block row' })
      + row('Workspace highlight', 'How the sidebar marks the open workspace.',
        pictureChoice('interface.workspaceMark', [[workspaceMark.soft, 'Softer mark'], [workspaceMark.name, 'Accent colour'], [workspaceMark.normal, 'Normal']]), { stack: true, keywords: 'workspace active selected current open highlight accent soft name color colour normal plain bold sidebar' }))
    + group('Files',
      row('File icons', 'Quiet: grey, with text files in the accent colour.',
        pictureChoice('interface.fileIcons', [[fileIcons.line, 'Line'], [fileIcons.quiet, 'Quiet']]), { stack: true, keywords: 'file folder icons colour color grey gray quiet line files panel' }))
    + group('Menus',
      row('Chosen item', 'How a list marks the item you’re on.',
        pictureChoice('interface.menuPick', [[menuPick.check, 'Checkbox'], [menuPick.soft, 'Soft'], [menuPick.solid, 'Solid']]), { stack: true, keywords: 'menu dropdown selected chosen current tick check highlight accent background' }))
    // Linux only (not macOS, which runs the same build): Wayland lets no app place its windows.
    + (onLinux ? group('Windows',
      row('Windowing system', 'On: X11, windows open where dropped. Off: Wayland, sharper text.',
        toggle('interface.runAsX11'), { keywords: 'x11 xwayland wayland window place drop detach position' })) : ''),
};

export default LAYOUT;
