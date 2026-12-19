<p align="center"><img src="docs/images/mark-128.png" width="64" height="64" alt=""></p>

<h1 align="center">Termilly</h1>

<p align="center"><b>Run shells. Orchestrate agents.</b><br>
Termilly brings terminals and AI agents together in a unified workspace where you can run, search, manage, and coordinate them.</p>

<p align="center">
  <a href="https://termilly.com"><img src="docs/images/link-website.svg" alt="termilly.com"></a>
  <a href="https://termilly.com/features/"><img src="docs/images/link-features.svg" alt="Features"></a>
  <a href="https://termilly.com/docs/"><img src="docs/images/link-docs.svg" alt="Docs"></a>
</p>

<p align="center">
  <a href="https://termilly.com/downloads/latest/TermillySetup.exe"><img src="https://img.shields.io/badge/Windows-Installer-0078D4?style=for-the-badge&logoColor=white&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTAgMGg3LjV2Ny41SDB6TTguNSAwSDE2djcuNUg4LjV6TTAgOC41aDcuNVYxNkgwek04LjUgOC41SDE2VjE2SDguNXoiLz48L3N2Zz4%3D" alt="Download for Windows"></a>
  <a href="https://termilly.com/downloads/latest/Termilly-arm64.dmg"><img src="https://img.shields.io/badge/macOS-Apple%20silicon-000000?style=for-the-badge&logoColor=white&logo=apple" alt="Download for macOS (Apple silicon)"></a>
  <a href="https://termilly.com/downloads/latest/Termilly-x64.dmg"><img src="https://img.shields.io/badge/macOS-Intel-000000?style=for-the-badge&logoColor=white&logo=apple" alt="Download for macOS (Intel)"></a>
  <a href="https://termilly.com/downloads/latest/termilly_amd64.deb"><img src="https://img.shields.io/badge/Debian%20%2F%20Ubuntu-.deb-E95420?style=for-the-badge&logoColor=white&logo=ubuntu" alt="Download for Debian and Ubuntu"></a>
</p>

<p align="center">
  <a href="https://github.com/termilly/termilly/releases/latest"><img src="https://img.shields.io/github/v/release/termilly/termilly?label=release" alt="Latest release"></a>
  <a href="https://termilly.com/downloads/"><img src="https://img.shields.io/endpoint?url=https%3A%2F%2Ftermilly.com%2Fdownloads%2Fstats%2Fdownloads-badge.json" alt="Downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/termilly/termilly" alt="License: Apache 2.0"></a>
  <a href="https://github.com/termilly/termilly/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/termilly/termilly/ci.yml?branch=main&label=CI" alt="CI"></a>
</p>

<p align="center">
  <a href="https://www.producthunt.com/products/termilly?utm_source=badge-follow&utm_medium=badge&utm_source=badge-termilly" target="_blank"><img src="https://api.producthunt.com/widgets/embed-image/v1/follow.svg?product_id=1364485&theme=light&size=small" alt="Termilly - terminal&#0032;and&#0032;AI&#0032;agent&#0032;manager&#0032;for&#0032;Windows&#0044;&#0032;mac&#0032;and&#0032;Linux | Product Hunt" width="54" height="20" /></a>
  <a href="https://www.reddit.com/r/termilly/"><img src="https://img.shields.io/badge/r%2Ftermilly-Join-FF4500?logo=reddit&logoColor=white" alt="Join r/termilly on Reddit"></a>
</p>

<p align="center"><a href="https://termilly.com"><img src="docs/images/shots/01-workspaces.webp" alt="Termilly with workspaces, terminals and agents side by side"></a></p>

## What it does

### Terminals

- **Workspaces.** Terminals grouped by project, with tabs, splits and docked panes. They come back after a restart, scrollback included.
- **Every shell.** PowerShell, cmd, Git Bash, WSL, SSH (with your `~/.ssh/config`), serial ports and network consoles, side by side.
- **Files.** Explore, search, preview and copy files, here or on a server.
- **Remote.** Your workspaces, terminals and agents from your phone or another computer.

### Agents

- **See which agent needs you.** Claude Code, Codex, GitHub Copilot and OpenCode show their state in the sidebar, with a notification when one needs you.
- **Chat view.** Answer an agent's questions in place and drop pictures into the prompt.
- **Team runs and workers.** Give one goal to a team, or let an agent hand part of its job to workers and wait for their reports.
- **Worktree per agent.** Each agent works on a branch of its own; you pick where its work goes.
- **Agent guides.** One guide for all your agents, per computer or per repository.

<p align="center">
  <img src="docs/images/shots/02-teams.webp" width="49%" alt="A team run: builders side by side and a reviewer">
  <img src="docs/images/shots/12-worktrees.webp" width="49%" alt="An agent's worktree and where its work goes">
</p>

### Git

- **The Git window.** Changes, history with a branch graph, and branches. Resolve merge conflicts yourself, or let an agent do it.
- **Issues to agents.** Type `gitissue:` in the Chat and pick one of the repository's open GitHub issues.

### Find and reuse

- **One search for everything.** Terminals, command history and output, even from a terminal you closed.
- **To do, Notepad and schedules.** Agents fill your To do list and write summaries to the Notepad; schedules run commands and prompts on time.
- **Snippets and Clipboard.** Saved commands with fill-in values, saved prompts, and everything you copied.
- **Scriptable.** A `termilly` command and an MCP server, so scripts and agents can use your terminals.

### Make it yours

- **Themes, fonts and backgrounds,** down to the smallest details.

See every feature on the [Features page](https://termilly.com/features/).

## Download

Windows 10 (1903 or later) and 11, macOS 15 or later, and Debian or Ubuntu (24.04 or later), 64-bit:

- **Windows:** [TermillySetup.exe](https://termilly.com/downloads/latest/TermillySetup.exe) (full, works offline) or [TermillySetup-online.exe](https://termilly.com/downloads/latest/TermillySetup-online.exe) (downloads .NET and WebView2 only if they're missing).
- **Mac:** [Termilly-arm64.dmg](https://termilly.com/downloads/latest/Termilly-arm64.dmg) (Apple silicon) or [Termilly-x64.dmg](https://termilly.com/downloads/latest/Termilly-x64.dmg) (Intel).
- **Debian and Ubuntu:** [termilly_amd64.deb](https://termilly.com/downloads/latest/termilly_amd64.deb), then `sudo apt install ./termilly_amd64.deb`.

Checksums are in [SHA256SUMS](https://termilly.com/downloads/latest/SHA256SUMS). The Windows installers are code-signed, and the Mac apps are signed and notarized by Apple.

## Build from source

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download) and Node.js 24: run `npm ci` once, the build uses it to bundle the page.

**Windows** (the WebView2 runtime comes with Windows 11 and current Windows 10):

```powershell
npm ci
dotnet build Termilly.slnx
dotnet run --project src/Termilly.Desktop
```

**Linux** (Ubuntu 24.04; WebKitGTK 4.1 for the window; on a Mac, the same `dotnet run` without the `apt` line):

```sh
sudo apt install dotnet-sdk-10.0 libwebkit2gtk-4.1-0
npm ci
dotnet run --project src/Termilly.Linux
```

**Tests and checks:**

```sh
dotnet test Termilly.slnx                    # on Linux: dotnet test tests/Termilly.Core.Tests
npm run check                                # lint, types, JavaScript tests, generated files, sizes, copies
```

**Installers:** `installer/build.ps1` builds the Windows setup (see [installer/README.md](installer/README.md)), `installer/linux/build-deb.sh` the .deb (see [installer/linux/README.md](installer/linux/README.md)), and `installer/mac/build-app.sh` the Mac .dmg files.

## How it's built

A .NET host with the UI in a web view: WPF and WebView2 on Windows, Photino with WebKitGTK on Linux and WebKit on macOS. The page is plain JavaScript modules (no framework, no bundler) on [xterm.js](https://xtermjs.org). Terminals run in ConPTY on Windows and pseudo terminals on Linux and macOS.

- `src/Termilly.App`: the code every platform runs: services, features, the phone server.
- `src/Termilly.Desktop`: the Windows app and the page (`wwwroot/`).
- `src/Termilly.Linux`: the Linux and macOS app.
- `src/Termilly.Pty`: pseudo terminals for every system.
- `src/Termilly.Host`: the background host that keeps shells running while the window is closed.
- `src/Termilly.Agent`: the `termilly` command, its MCP server, and the hooks agents call.
- `docs/`: design notes and the [coding standards](docs/coding-standards.md).

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/termilly/termilly/issues). Before a pull request, please read [CONTRIBUTING.md](CONTRIBUTING.md): contributors sign a short [CLA](CLA.md). Security problems go through [private reporting](SECURITY.md), not public issues.

## License

Termilly is licensed under the [Apache License 2.0](LICENSE). It includes third-party components under their own licenses: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Termilly is an independent project, not affiliated with or endorsed by Anthropic. "Claude" and "Claude Code" are Anthropic's products and trademarks; Termilly works with them.
