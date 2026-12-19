# Changelog

What changed in each release. Termilly says in its title bar when a newer one is out.

## 1.11.0 (2026-12-19)

Main features:

- **Team runs:** give one goal to a team of agents. An Orchestrator plans it, builders build each task in its own worktree, and a reviewer checks every change.
- **Workers:** an agent hands part of its job to other agents and gets their reports back.
- **Worktree per agent:** each agent can work on a branch of its own. When it's done, you choose where its work goes.
- **Chat view:** Interact with your agent in a chat-style interface, answer its questions directly, and choose how much of its output you see. Switch between chat and native mode from terminal's titlebar.
- **Agent guides:** set the rules every agent follows.
- **Merge conflicts:** resolve them in the Git window, or have an agent suggest a fix.
- **GitHub Copilot and OpenCode:** they run alongside Claude Code and Codex, with the same Termilly tools (MCP)

Smaller features:

- **Terminal name by task:** agent terminals are named after what they're working on.
- **Prompts as snippets:** save prompts as snippets and send them to an agent.
- **To do task page:** you can now attach files to To do items and implement tasks directly from chat by typing todo:
- **Quick bar:** pin what you use most.
- **Sidebar:** groups and a filter.
- **Restart or reconnect:** restart or reconnect a terminal in place.

## 1.10.1 (2026-11-27)

- **Background tasks:** see the commands Claude Code and Codex run in the background, with their output.
- **Faster start:** agents resume while the application is still opening, with the last selected Workspace priority
- **Scheduled snippets:** a schedule can run a snippet with its variables filled in.
- **Look:** turn off workspace color dots and sidebar tree lines, and pick how dropdown menus mark the chosen item.

Fixes:

- Workspace sidebar could show yellow or gray representing fake agent activity for terminals.
- Turning off background shells: It will not kill running processes until Termilly closes. Agents resume their sessions at the next start.
- Disable default WebView context menus across the application.

## 1.10.0 (2026-11-25)

- **Notification center:** a sidebar grouped by workspace.
- **Themes:** you can now import color schemes from other terminals.
- **Backgrounds:** window transparency, background image or theme gradient in your theme's colors.
- **Snippets:** save selected terminal text as a snippet.

Fixes:

- Low memory setting keeps Termilly lighter, especially when minimized.
- macOS: Big bursts of output no longer freeze the window.
- macOS: right language for shells, Paste from the menus, the window fits the screen.
- Many small fixes.

## 1.9.3 (2026-11-20)

Fixes:

- Non-English letters no longer show as "?" in the status line.

## 1.9.2 (2026-11-20)

Fixes:

- New version notice now shows in the Minimal layout and on macOS.

## 1.9.1 (2026-11-20)

- **Automatic updates:** Termilly updates itself at start and rolls back if the update fails (Settings › About).

Fixes:

- Compact and Minimal terminal views: fixes for the prompt box, reply width, @ files and pasted text, Codex's start-up questions and right-click.
- Minimal layout: right-click a workspace to close it.
- Minimal layout: the workspace name opens the list of workspaces while the dock is hidden.

## 1.9.0 (2026-11-18)

- **Git and GitHub:** commit, push, pull requests, Issues, graph, local history, line staging, cleanup and checks.
- **Minimal layout:** the Minimal look for panes, docked tools and other windows, with names shown as a line or on hover.
- **Autocomplete:** ghost text, or a dropdown list on Ctrl+Shift+Space, and history kept per shell.
- **Snippets:** auto discover snippets from git folder, VS Code tasks, new snippets quick picker.
- **To do:** mcp edit and delete tasks, review an agent's git changes.
- **Needs you:** a short flash on the terminal you jump to from a notification.

Fixes:

- Duplicate replies after resizing Claude Code on Windows.
- Copy and paste in detached terminals.
- Compact view: long replies were cut short, and the permission card and prompt jump have been fixed.
- Bold and italic Markdown links conversion to links in terminal outputs
- Path links, remote rendering, and autocomplete in bash and zsh.
- Many small fixes.

## 1.8.1 (2026-11-14)

- **Compact and Minimal views:** follow an agent one line per step, or see only your prompts and its answers. Pick one with the new button in the terminal's title bar.
- **Set aside:** a new button in the terminal's title bar takes the terminal out of the layout without closing it. Bring it back from the sidebar, agents included.

Fixes:

- **Mac:** drag the window to another display, or while another app is in front.
- Many small fixes.

## 1.8.0 (2026-11-13)

- **Mac support:** Termilly now runs on Mac.
- **Codex support:** use Codex natively in Termilly.
- **AIs talk to Termilly:** they can use your terminals, To do, schedules and Notepad.
- **AIs work together:** one AI does a task, another checks it.
- **New status bar:** model picker, usage meter, cost and git branch under each terminal.
- **To do on servers:** tasks for a server get done right on that server.
- **Faster updates:** you see the update happen, and your terminal is back first.

Fixes:

- **Resizing:** occasional flicker when resizing.
- **Phone:** Codex works on the phone.
- Many small fixes.

## 1.7.0 (2026-11-08)

- **To do:** task lists for workspaces, terminals and SSH hosts; Claude Code can implement a task and send it back for your review.
- **Schedules:** run commands, snippets and agent prompts on a schedule, with reports and notifications.
- **Remote:** To do and Schedules on your phone.
- **Title bar:** move its buttons to any edge of the window.
- **What's new:** see what changed after each update.

Fixes:

- **Windows:** a panel dropped past the screen's left or top edge no longer crashes Termilly.
- Various smaller improvements and bug fixes.

## 1.6.2 (2026-11-06)

- **Detachable windows:** move terminals, the Notepad and Snippets into their own windows.
- **Prompts and replies:** extended view now displays your prompts, responses and tool calls.
- **Notepad:** toolbar, status bar, line numbers, text size, and docking on any edge.
- **More shells:** shell integration for zsh, fish, nushell, tcsh and ksh, and shells from package managers.
- **Clipboard:** new switches to pause it, or to keep only what you copy in Termilly.
- **Remote control:** create and close workspaces and terminals from another computer, when its Settings allow it.
- **Zoom:** use keyboard shortcuts to zoom the whole app, or just terminal fonts.

Fixes:

- **Linux:** no white flash at start, rounded windows, and the first start follows your light or dark mode.
- **Remote:** no longer limited to private network ranges, so it works on any subnet.
- **Detached windows:** a window on a monitor that's gone comes back.
- Various smaller improvements and bug fixes.

## 1.6.1 (2026-11-02)

- **Remote computers:** remote terminals now show the right badge and Prompt history, and notify you when the connection is lost.
- **WSL:** fixed the Files panel in WSL terminals; it now follows the shell's folder.
- **Typing:** fixed occasional short freezes in terminals with a long history.

## 1.6.0 (2026-11-01)

- **Remote:** Access your workspaces, terminals, and agent sessions from your phone or another PC.
- **Search:** Improved search with detected paths, files, and URLs grouped into separate lists.
- **History:** Choose how long to keep your terminal history.
- **Clipboard:** Keep track of everything you copy, including text, images, and links.
- **Prompt history:** Browse prompts sent to agents in your terminals, organized by date and time.
- **Keyboard:** Customize any Termilly keyboard shortcut.
- **Terminal improvements:** Faster scrolling, scrollable long menus, and automatic detection of files, paths, and URLs.
- Various improvements and bug fixes.

## 1.5.0 (2026-10-30)

- **Notepad:** write down quick notes, save them to files or copy them to workspace and terminal notes.
- **Links:** highlighted under the mouse; Ctrl+click opens .html files in your browser, and Ctrl+C copies the link.
- Bugfix for auto update feature

## 1.4.0 (2026-10-29)

- **File Explorer:** explore, search, preview files and copy them between workspaces.
- **Sounds:** configure sounds when there is a pending action or error.
- Updates install more reliably.

## 1.3.0 (2026-10-26)

- **Actions:** open your browser, your editor or a web search from a shortcut or the context menu.
- **Snippets:** type `Snippet:` and execute one directly from terminal line.
- **Help:** each page in Settings window can take you straight to Docs page.
- **Links:** URLs, folders and files can now be opened directly from the terminal (Ctrl+click).

## 1.2.0 (2026-10-22)

- **Ask before quitting** while a command or an agent is still running.
- **Minimize and Close to the tray** (Windows).

## 1.1.0 (2026-10-21)

- **Updates** are handled by Termilly instead of manually running setup.
- **Snippets at the prompt:** type `snippet:` to pick one.
- **Images in the Git window,** before and after.
- **Notifications** while Termilly is minimized or behind other windows.
- Minor bugfixes.

## 1.0.0 (2026-10-20)

Initial version.
