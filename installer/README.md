# Termilly Setup

`TermillySetup.exe` installs Termilly on Windows 10 (1903+) and 11, 64-bit. It's a WPF program on .NET Framework 4.8, which every supported Windows already has, so setup itself needs nothing installed first. It looks like Termilly: its Light theme, controls and logo, in Geist (carried inside setup) and Consolas. One window, the Pill: Install is one click from the first page, with Options and the license as links; it stops at the checks only when one needs you, and the Done page links to the docs and Termilly's social places.

## Building

```powershell
powershell -ExecutionPolicy Bypass -File installer\build.ps1            # dist\TermillySetup-<version>.exe, about 270 MB
powershell -ExecutionPolicy Bypass -File installer\build.ps1 -NoPrereqs # dist\TermillySetup-<version>-online.exe, about 10 MB
```

The script:

1. Builds Termilly (Release), which needs Node.js 24 with npm (the build bundles the page). The version comes from `Directory.Build.props`.
2. Downloads the .NET 10 Desktop Runtime and WebView2 standalone installers into `installer\.cache`. It does this once (`-Refresh` gets newer ones) and checks they're signed by Microsoft.
3. Builds the setup program.
4. Appends the payload to it:
   - a zip of `app/`, `prereqs/` and `version.txt`;
   - then a footer: offset, SHA-256 and `TMLYPAY1`.

**Signing.** Sign the finished exe afterwards (`signtool sign /fd sha256 /tr <timestamp> /td sha256 …`). Setup still finds its payload behind the signature.

## Release builds (GitHub Actions)

`.github/workflows/release.yml` builds both installers on clean machines: Windows setup (full and online) on
`windows-latest` and the `.deb` (`linux/build-deb.sh`) on Ubuntu 24.04, each after the tests pass on its system.
Start it from **Actions › Release › Run workflow** (or `gh workflow run release.yml --ref <branch>`).

- **Without "publish"**: a test build. The installers can be downloaded from the run's page for one day.
- **With "publish"**: also creates the GitHub Release `v<version>` with the installers and `SHA256SUMS`, and the
  same installers under fixed names (`TermillySetup.exe`, `TermillySetup-online.exe`, `termilly_amd64.deb`). Its notes
  are the version's section of `CHANGELOG.md`. It stops early if `v<version>` is already released, so bump
  `<Version>` in `Directory.Build.props` first. Every version stays downloadable there.

**termilly.com/downloads** is filled by hand: the server only lets the maintainer in, so the workflow can't reach
it. After a release, run `deploy/publish-release.sh` from the termilly-site repo (`--dry-run` first). It downloads the
release from GitHub and checks it, uploads it to `/downloads/<version>/` and, under the fixed names, `/downloads/latest/`
(what the site's download buttons link to), then writes `latest.json`, signed with the release signing key, which tells
running Termillys an update is out (the app checks the signature first). Last, it removes every older version from
the server, so it holds only the newest one; `--prune` does just that step.

## What it does

- **Prerequisites.** It installs only what's missing:
  - It downloads the .NET 10 Desktop Runtime and WebView2 from Microsoft first.
  - It gives up after 15 s without a connection or 20 s without progress.
  - It then uses the copies inside setup.
  - Every installer must be Authenticode-signed by Microsoft before it runs.
  - .NET installs machine-wide, so Windows asks for administrator permission once.
- **Install.**
  - Default: for the current user, in `%LOCALAPPDATA%\Programs\Termilly`, with no admin.
  - "All users": restarts elevated and uses Program Files.
  - Files are unpacked next to the old ones and swapped in. A failure puts the old install back.
- **Windows integration.** All of it is optional:
  - Start menu and desktop shortcuts.
  - "Open in Termilly" on folders, folder backgrounds and drives (`Termilly.exe --open "%V"`).
  - The `termilly` command on PATH, on by default (`bin\termilly.cmd`, so `agent\claude.exe` stays off PATH):
    `termilly` starts Termilly, `termilly <folder>` or `termilly .` opens it there, and `termilly list`, `state`,
    `open`… are the scripting commands.
  - Agent integration and sign-in shells, written into Termilly's own settings.
- **Fonts.** Geist, Geist Mono, DM Sans and JetBrains Mono NL (`fonts/README.md`), each only when the computer doesn't have it: for the
  current user, or for all users with "All users". Not with `--no-windows-integration` or an update at start.
  - An Apps & features entry.
- **Uninstall.**
  - Setup keeps a copy of its program part (about 200 KB, no payload) in the install folder for Apps & features.
  - It removes everything it added, plus Termilly's sign-in entry and toast registration.
  - Of the fonts, only the ones setup installed. One still in use by a program stays.
  - It keeps `%LOCALAPPDATA%\Termilly` unless asked to remove it.
- **Log.** Everything goes to `%TEMP%\TermillySetup-*\setup.log`.

## Without the wizard

```
TermillySetup.exe --quiet [--all-users] [--dir PATH] [--desktop] [--no-path] [--sign-in] [--offline]
                          [--no-start-menu] [--no-explorer] [--no-agent] [--start]
TermillySetup.exe --uninstall --quiet [--remove-data]
```

Exit codes: 0 done, 1 failed (see the log), 740 run it as administrator (for all users). `--start` starts
Termilly when it's done, installed or not: an update from inside Termilly runs setup this way, after closing it.

## macOS

`installer/mac/build-app.sh [arm64|x64]` (on a Mac; both by default) builds `dist/Termilly-<version>-<arch>.dmg`
and `.zip` (what updates will download). It needs Node.js 24 with npm, which the build bundles the page with:

- **Layout.** Termilly as built goes whole in `Termilly.app/Contents/Resources/app`, with one .NET runtime beside
  it in `Contents/Resources/dotnet` (Microsoft's newest .NET 10 for macOS, checked against its SHA-512). Every launcher
  in it finds that runtime relative to its own folder (`AppHostRelativeDotNet`), so the Mac needs no .NET installed.
  `Contents/MacOS` holds only the app's program: a copy of termilly's launcher and a link to `termilly.dll`, so
  Termilly runs as Termilly.app (name, icon, notifications, permissions) from its files in Resources. macOS counts
  every file in `Contents/MacOS` as code, which is why nothing else lives there.
- **Signing.** Every program and library, then the app, with the hardened runtime and `entitlements.plist` (what
  .NET's JIT needs). With `MAC_SIGN_IDENTITY` set to a Developer ID Application identity it signs for release and
  also signs the `.dmg`; without it, ad hoc, which is enough to test but macOS warns when the app is opened.
- **Disk image.** Written with `hdiutil makehybrid` and compressed, so it doesn't mount anything (which hangs on a Mac
  without a desktop session, such as a rented one over ssh).
- **Fonts.** Geist, Geist Mono, DM Sans and JetBrains Mono NL (`fonts/README.md`) go in `Contents/Resources/fonts`, which macOS
  loads for Termilly alone (`ATSApplicationFontsPath`). Nothing is installed on the Mac.
- `Info.plist`: bundle ID `com.termilly.app` (permanent: macOS ties permissions to it), macOS 15 or later (.NET 10's
  minimum). The icon uses the Linux sizes up to 256 px plus `icons/termilly-512.png` and `-1024.png` from
  `branding/make-icon.ps1`.
