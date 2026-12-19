# Termilly's shell integration on a remote host, for fish: what termilly.sh does for bash and zsh. The installer
# (RemoteIntegration.cs) puts it in ~/.termilly and a line that loads it in fish's conf.d. Over ssh (and in WSL)
# Termilly only sees what reaches the terminal, so this reports as escape sequences:
#   OSC 7 the folder, OSC 633;P;TermillyGit= the repository's branch and changes, OSC 633;P;TermillyRemote= the
#   integration's version, and OSC 133 prompt and command marks where fish doesn't send its own,
# and runs claude with hooks (termilly-hook.sh) that report what Claude Code is doing.
# It does nothing outside Termilly: only a terminal Termilly opened sets LC_TERMILLY, and ssh passes LC_* on.
# A fish Termilly started on this machine (TERM_PROGRAM, which ssh doesn't pass) has its own integration.

test "$LC_TERMILLY" = 1; or exit 0
test "$TERM_PROGRAM" != Termilly; or exit 0
status is-interactive; or exit 0
test -f ~/.termilly/termilly.sh; or exit 0

# The version is termilly.sh's, so the two are always installed and updated together.
set -l __termilly_version (string match -r '^TERMILLY_REMOTE_VERSION=(\d+)' < ~/.termilly/termilly.sh)[2]
# Loaded once per shell; an update loads again over an older version.
test "$__termilly_loaded" != "$__termilly_version"; or exit 0
set -g __termilly_loaded $__termilly_version
set -g __termilly_reported

# An escape sequence for Termilly; inside tmux wrapped as passthrough (tmux drops it unless allow-passthrough is on).
function __termilly_osc
    if test -n "$TMUX"
        printf '\ePtmux;\e\e]%s\a\e\x5c' $argv[1]
    else
        printf '\e]%s\a' $argv[1]
    end
end

# The repository the shell is in: branch|changed files|ahead|behind|upstream|root, or nothing outside one.
function __termilly_git
    set -l root
    type -q git; and set root (git rev-parse --show-toplevel 2>/dev/null)
    if test -z "$root"
        __termilly_osc '633;P;TermillyGit='
        return 0
    end
    set -l out
    if type -q timeout
        set out (env GIT_OPTIONAL_LOCKS=0 timeout 2 git status --porcelain=v2 --branch 2>/dev/null)
    else
        set out (env GIT_OPTIONAL_LOCKS=0 git status --porcelain=v2 --branch 2>/dev/null)
    end
    set -l branch ''
    set -l upstream ''
    set -l ahead 0
    set -l behind 0
    set -l changed 0
    for line in $out
        switch $line
            case '# branch.head *'
                set branch (string sub -s 15 -- $line)
            case '# branch.upstream *'
                set upstream (string sub -s 19 -- $line)
            case '# branch.ab *'
                set -l ab (string split ' ' -- $line)
                set ahead (string trim -c + -- $ab[3])
                set behind (string trim -c - -- $ab[4])
            case '#*' ''
            case '*'
                set changed (math $changed + 1)
        end
    end
    __termilly_osc "633;P;TermillyGit=$branch|$changed|$ahead|$behind|$upstream|$root"
end

# Each time the prompt shows: the version (once), the folder and the repository.
function __termilly_prompt --on-event fish_prompt
    if test -z "$__termilly_reported"
        set -g __termilly_reported 1
        __termilly_osc "633;P;TermillyRemote=$__termilly_loaded"
        # In WSL: which distribution, for the Files panel (\\wsl.localhost\<distribution> on Windows).
        test -n "$WSL_DISTRO_NAME"; and __termilly_osc "633;P;TermillyWsl=$WSL_DISTRO_NAME"
    end
    __termilly_osc "7;file://$hostname$PWD"
    __termilly_git
end

# fish 4 marks prompts and commands itself (its command mark carries the line). Older fish: Termilly's marks, a
# prompt starts, then before each command its line (on one line: the mark ends at a newline) and the command starts,
# and after it how it ended. Defined after __termilly_prompt, so the prompt's mark comes after its reports.
if not status test-feature mark-prompt 2>/dev/null
    function __termilly_prompt_mark --on-event fish_prompt
        __termilly_osc '133;A'
    end
    function __termilly_preexec --on-event fish_preexec
        __termilly_osc "633;E;"(string replace -ra '[\n\r\a\e]' ' ' -- $argv[1])
        __termilly_osc '133;C'
    end
    function __termilly_postexec --on-event fish_postexec
        __termilly_osc "133;D;$status"
    end
end

# Claude Code with Termilly's hooks, as termilly.sh's claude function adds them: Claude Code runs hooks in a session
# of their own, without this terminal, so the hooks get its device in TERMILLY_TTY.
function claude --description 'Claude Code, reporting to Termilly'
    # The shell's own terminal device (pts/3 on Linux, ttys003 on macOS), also when claude's input is a pipe.
    set -l tty (ps -o tty= -p $fish_pid 2>/dev/null | string trim)
    if test -z "$tty"; or string match -qr '^\?' -- $tty
        set tty ''
    else
        set tty /dev/$tty
    end
    # Inside tmux the hooks' reports go out as passthrough, which tmux drops unless the pane allows it (off by
    # default since tmux 3.3). Only this pane, and only once claude runs in it.
    test -n "$TMUX"; and tmux set-option -p allow-passthrough on >/dev/null 2>&1
    # The folder and its repository: `cd project; claude` starts Claude without a prompt in between.
    __termilly_osc "7;file://$hostname$PWD"
    __termilly_git
    # ConEmuANSI, as Termilly sets it for local shells: Claude Code then reports its progress (OSC 9;4) and clears it
    # whenever it stops, also when Esc or Ctrl+C interrupts a turn, which no hook reports. env runs the claude on
    # PATH, not this function.
    # Termilly's status line (limits, context, cost) runs the user's own through python3; without it, the hooks alone,
    # so their status line stays.
    set -l settings ~/.termilly/claude-settings.json
    if not type -q python3; and test -f ~/.termilly/claude-hooks.json
        set settings ~/.termilly/claude-hooks.json
    end
    if test -f $settings
        env ConEmuANSI=ON TERMILLY_TTY=$tty claude --settings $settings $argv
    else
        env ConEmuANSI=ON claude $argv # removed from this host while the shell was open
    end
end
