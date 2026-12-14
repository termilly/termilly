# Fonts Termilly brings

One folder per family, named after the family, with its license (`OFL.txt`) beside the files. The folder's name is how
setup asks the computer whether it has the family, so it must be the family's name exactly.

| Family | From | Version |
|---|---|---|
| Geist | https://github.com/vercel/geist-font, release v1.9.2, `fonts/Geist/ttf` | 1.800 |
| Geist Mono | the same release, `fonts/GeistMono/ttf` | 1.700 |
| DM Sans | https://github.com/googlefonts/dm-fonts at 4412393, `Sans/fonts/ttf` | 4.004 |
| JetBrains Mono NL | https://github.com/JetBrains/JetBrainsMono, release v2.304, `fonts/ttf` (the NL files: no ligatures) | 2.304 |

Static files, nine weights (JetBrains Mono NL: eight), upright and italic. Not the variable ones: Windows lists the variable DM Sans as
"DM Sans 14pt".

All four are under the SIL Open Font License 1.1, not Termilly's Apache License 2.0.

## Where they go

A family is installed only when the computer doesn't have it.

- **Windows:** setup copies it into the fonts of the user (or of all users) and removes it again on uninstall
  (`installer/TermillySetup/Engine/BundledFonts.cs`).
- **Linux:** the package links it into `/usr/share/fonts/truetype/termilly` and removes the links with the package
  (`installer/linux/postinst`, `postrm`).
- **macOS:** the fonts sit in `Termilly.app` and macOS loads them for Termilly alone (`installer/mac/Info.plist`).

Termilly run from a build folder installs none.
