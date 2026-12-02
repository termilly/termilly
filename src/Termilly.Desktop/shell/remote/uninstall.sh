#!/bin/sh
# Takes Termilly's shell integration off this host again ("Remove Termilly from this host"): the line in
# ~/.bashrc, ~/.bash_profile and ~/.zshrc that sources it, fish's conf.d file that does, and ~/.termilly. Shells already
# open keep it until they exit.

for rc in "$HOME/.bashrc" "$HOME/.bash_profile" "$HOME/.zshrc"; do
  [ -f "$rc" ] && grep -q '\.termilly/termilly\.sh' "$rc" || continue
  # Written back with cat, so the file keeps its permissions (and stays a symlink's target).
  grep -v '\.termilly/termilly\.sh' "$rc" > "$rc.termilly-tmp" && cat "$rc.termilly-tmp" > "$rc"
  rm -f "$rc.termilly-tmp"
done
fish_loader="${XDG_CONFIG_HOME:-$HOME/.config}/fish/conf.d/termilly.fish"
# Only the installer's own file, not one of the user's that happens to have the name.
[ -f "$fish_loader" ] && grep -q '\.termilly/termilly\.fish' "$fish_loader" && rm -f "$fish_loader"
rm -rf "$HOME/.termilly"
printf 'Termilly is no longer set up on this host. Open a new shell to finish.\n'
