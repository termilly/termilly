// @ts-check
// Settings › Appearance › Layout: Normal or Minimal, terminal names in Minimal, how workspaces look in the sidebar and dock,
// the title bar logo (a trial), the Files panel's icons, how menus mark the chosen item, and on Linux the windowing system.

import { sys, SYSTEM_NAME } from '../host.js';
import { ICONS } from '../ui.js';
import { row, toggle, group, seg, choices } from './controls.js';
import { pictureChoice } from './appearancepictures.js';
import { SECTION } from './page.js';
import { SETTING_VALUES } from '../constants.js';
import { LAYOUT_SETTING } from '../panebar.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { layout, paneNames, menuPick, tabMark, minimalButtons, fileIcons, sidebarMark, workspaceMark, workspaceTransition, logoColors, recentlyClosedRows } = SETTING_VALUES;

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
    + row('Gaps between panels', 'Space and rounded corners around the sidebar, terminals and panels.', toggle('interface.panelGaps'), { keywords: 'gap gaps spacing space rounded corners radius square flat joined panels sidebar terminals minimal' })
    + row('Full pane outline', 'Mark the selected pane on all sides instead of just the left.',
      toggle('interface.fullPaneOutline'), { needs: '!interface.panelGaps', keywords: 'focused active terminal border vertical line frame' })
    + row('Window status bar', 'Along the window’s bottom: the version, plan limits and the branch.', toggle('interface.windowStatusBar'), { keywords: 'status bar footer bottom window version limits branch' })
    + row('Tabbed terminals', 'How terminals in tabs mark the one on screen.',
      pictureChoice('interface.tabMark', [[tabMark.line, 'Line'], [tabMark.outline, 'Outline'], [tabMark.joined, 'Joined'], [tabMark.soft, 'Soft']]), { stack: true, keywords: 'tab tabs shown active selected accent line outline border joined soft' }))
    // A trial: once its colours are picked, this goes.
    + group('Title bar logo',
      row('Colours', 'As drawn, or the square and the letters in the theme’s colours.',
        seg('interface.logoColors', [[logoColors.original, 'As drawn'], [logoColors.accent, 'Accent'], [logoColors.text, 'Text'], [logoColors.muted, 'Muted'],
          [logoColors.raisedAccent, 'Accent letters'], [logoColors.raisedText, 'Text letters']]), { keywords: 'logo title bar icon colour color square letters accent' }))
    + group('Workspaces',
      row('Colour dots', 'Each workspace’s colour, in the sidebar, menus and dock.', toggle('interface.workspaceDots'), { keywords: 'workspace color colour dot square sidebar dock minimal' })
      + row('Colour names', 'Each workspace’s name in its colour, in the sidebar.', toggle('interface.workspaceNameColors'), { keywords: 'workspace color colour name text sidebar' })
      + row('Tree lines', 'The line in the sidebar from a workspace to its terminals.', toggle('interface.treeLines'), { keywords: 'workspace tree line vertical sidebar terminals' })
      + row('Highlight', 'How the sidebar marks the terminal you’re in.',
        pictureChoice('interface.sidebarMark', [[sidebarMark.terminal, 'Terminal'], [sidebarMark.row, 'Full row'], [sidebarMark.block, 'Block'], [sidebarMark.bar, 'Bar']]), { stack: true, keywords: 'workspace terminal active selected current focused highlight accent background sidebar bar block row' })
      + row('Workspace highlight', 'How the sidebar marks the open workspace.',
        pictureChoice('interface.workspaceMark', [[workspaceMark.soft, 'Softer mark'], [workspaceMark.name, 'Accent colour'], [workspaceMark.normal, 'Normal']]), { stack: true, keywords: 'workspace active selected current open highlight accent soft name color colour normal plain bold sidebar' })
      + row('Animate switching', 'The new workspace moves in while the one you left fades.', toggle('interface.workspaceAnimation'), { keywords: 'workspace switch change animation transition motion effect' })
      + row('Switching style', 'Slide: up or down, as in the list. Sideways: from the right or left.',
        seg('interface.workspaceTransition', [[workspaceTransition.slide, 'Slide'], [workspaceTransition.sideways, 'Sideways'], [workspaceTransition.zoom, 'Zoom'], [workspaceTransition.fade, 'Fade']]), { needs: 'interface.workspaceAnimation', keywords: 'workspace switch change animation transition motion effect slide sideways zoom fade' })
      + row('Recently closed Agents', 'How many the sidebar lists. Show all opens the rest in search.',
        seg('interface.recentlyClosedRows', choices(recentlyClosedRows.all, String)), { keywords: 'recently closed agents history reopen rows count how many sidebar group' }))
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
