using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using Termilly.Desktop;

namespace Termilly.Core.Tests;

/// <summary>Termilly on a server (shell/remote, RemoteIntegration.cs): what it reports and how it's set up.</summary>
public sealed class RemoteIntegrationTests : IDisposable
{
    private static readonly string Scripts = Path.GetFullPath(Path.Combine(
        AppContext.BaseDirectory, "..", "..", "..", "..", "..", "src", "Termilly.Desktop", "shell", "remote"));

    private readonly string _home = Path.Combine(Path.GetTempPath(), "termilly-remote-" + Guid.NewGuid().ToString("N"));

    public RemoteIntegrationTests() => Directory.CreateDirectory(_home);

    public void Dispose() => Directory.Delete(_home, recursive: true);

    private static string Base64(string text) => Convert.ToBase64String(Encoding.UTF8.GetBytes(text));

    [Fact]
    public void A_remote_hook_speaks_only_for_its_own_terminal()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        var sent = Base64("""{"event":"PreToolUse","pane":"other","session":"s1","tool":"Bash","target":"git","file":"/etc/passwd","cwd":"/srv","dirs":["/x"]}""");
        var e = AgentHooks.ParseRemote("tab-1", "PreToolUse", sent);

        Assert.NotNull(e);
        Assert.Equal("tab-1", e.Pane);
        Assert.Equal("PreToolUse", e.Event);
        Assert.Equal("s1", e.Session);
        Assert.Equal("Bash", e.Tool);
        Assert.Equal("git", e.Target);
        // Paths on the server mean nothing here (and the change preview would read this PC's files).
        Assert.Null(e.File);
        Assert.Null(e.Cwd);
        Assert.Null(e.Dirs);
    }

    [Fact]
    public void A_remote_hook_without_a_readable_message_still_reports_its_event()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        Assert.Equal("Stop", AgentHooks.ParseRemote("t", "Stop", "")?.Event);
        Assert.Equal("Stop", AgentHooks.ParseRemote("t", "Stop", "not base64!")?.Event);
        Assert.Equal("Stop", AgentHooks.ParseRemote("t", "Stop", Base64("[1,2]"))?.Event);
    }

    [Fact]
    public void Odd_remote_hooks_are_dropped()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        Assert.Null(AgentHooks.ParseRemote("t", null, ""));
        Assert.Null(AgentHooks.ParseRemote("t", "Pre;Tool", ""));
        Assert.Null(AgentHooks.ParseRemote("t", "Stop", new string('A', 20_000)));
    }

    [Fact]
    public void Ssh_passes_the_variable_on()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        var ssh = SessionProfiles.SshCommand;
        Assert.Equal($"{ssh} -o SendEnv=LC_TERMILLY -J bastion deploy@db1", RemoteIntegration.WithSendEnv($"{ssh} -J bastion deploy@db1"));
        var own = $"{ssh} -o SendEnv=LC_TERMILLY host";
        Assert.Equal(own, RemoteIntegration.WithSendEnv(own));
        Assert.Equal("mosh host", RemoteIntegration.WithSendEnv("mosh host"));
    }

    [Fact]
    public void Every_terminal_says_it_is_in_Termilly()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        var profile = new SessionProfile("x", "x", "x", "bash", "x", ProfileSources.Local);
        Assert.Equal("1", SessionLaunch.EnvironmentFor(profile, null)[RemoteIntegration.Variable]);
    }

    [Fact]
    public void The_installer_carries_the_scripts_and_their_version()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        var installer = RemoteIntegration.Installer(Scripts);
        Assert.Contains("cat > \"$d/termilly.sh\"", installer);
        Assert.Contains("cat > \"$d/termilly-hook.sh\"", installer);
        Assert.Contains("cat > \"$d/claude-settings.json\"", installer);
        Assert.DoesNotContain('\r', installer);
        Assert.True(RemoteIntegration.VersionIn(Scripts) >= 1);

        // The hooks run the remote hook script, for every event the local hook has.
        var settings = JsonNode.Parse(ClaudeHookSettings.ForRemote())!["hooks"]!.AsObject();
        Assert.Contains("PreToolUse", settings.Select(p => p.Key));
        Assert.Contains("termilly-hook.sh\" hook 1 Stop", settings["Stop"]!.ToJsonString().Replace("\\u0022", "\""));
    }

    [Fact]
    public void The_install_line_stays_out_of_history_and_reads_exactly_the_installer()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        var line = RemoteIntegration.InstallCommand(1234);
        Assert.StartsWith(" ", line);
        Assert.Contains("head -c 1234", line);
        Assert.Contains("stty -echo -icanon", line);
        Assert.DoesNotContain('\n', line);
    }

    // ---- The scripts themselves (Linux) ----

    private const string Fish = "/usr/bin/fish";

    private static (int Code, string Output) Run(
        string file, string arguments, string home, string? input = null, string? cwd = null, string shell = "/bin/bash")
    {
        var start = new ProcessStartInfo(file, arguments)
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = cwd ?? home,
        };
        start.Environment["HOME"] = home;
        start.Environment["SHELL"] = shell;
        start.Environment["XDG_CONFIG_HOME"] = null;
        using var process = Process.Start(start)!;
        process.StandardInput.Write(input ?? "");
        process.StandardInput.Close();
        var output = process.StandardOutput.ReadToEnd() + process.StandardError.ReadToEnd();
        process.WaitForExit();
        return (process.ExitCode, output);
    }

    [Fact]
    public void The_scripts_parse()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        foreach (var script in new[] { "termilly-hook.sh", "uninstall.sh" })
        {
            Assert.Equal(0, Run("/bin/sh", $"-n \"{Path.Combine(Scripts, script)}\"", _home).Code);
        }
        Assert.Equal(0, Run("/bin/bash", $"-n \"{Path.Combine(Scripts, "termilly.sh")}\"", _home).Code);
        if (File.Exists("/usr/bin/zsh"))
        {
            Assert.Equal(0, Run("/usr/bin/zsh", $"-n \"{Path.Combine(Scripts, "termilly.sh")}\"", _home).Code);
        }
        if (File.Exists(Fish))
        {
            Assert.Equal(0, Run(Fish, $"-n \"{Path.Combine(Scripts, "termilly.fish")}\"", _home).Code);
        }
    }

    [Fact]
    public void Installing_and_removing_leaves_the_rc_file_as_it_was()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var bashrc = Path.Combine(_home, ".bashrc");
        const string original = "# mine\nalias ll='ls -l'";  // no newline at the end
        File.WriteAllText(bashrc, original);

        var installed = Run("/bin/sh", "-s", _home, RemoteIntegration.Installer(Scripts));
        Assert.Equal(0, installed.Code);
        Assert.Contains("Termilly is set up on this host.", installed.Output);
        foreach (var file in new[] { "termilly.sh", "termilly-hook.sh", "uninstall.sh", "claude-settings.json" })
        {
            Assert.True(File.Exists(Path.Combine(_home, ".termilly", file)), file);
        }
        Assert.Contains(".termilly/termilly.sh", File.ReadAllText(bashrc));
        Assert.False(File.Exists(Path.Combine(_home, ".zshrc"))); // bash user without one: left alone
        Assert.False(Directory.Exists(Path.Combine(_home, ".config", "fish"))); // nor fish, without its folder

        // Twice is the same as once.
        Run("/bin/sh", "-s", _home, RemoteIntegration.Installer(Scripts));
        Assert.Single(File.ReadAllLines(bashrc), l => l.Contains(".termilly/termilly.sh"));

        var removed = Run("/bin/sh", Path.Combine(_home, ".termilly", "uninstall.sh"), _home);
        Assert.Equal(0, removed.Code);
        Assert.False(Directory.Exists(Path.Combine(_home, ".termilly")));
        Assert.Equal(original + "\n", File.ReadAllText(bashrc));
    }

    [Fact]
    public void A_bash_profile_loads_it_too_and_loses_the_line_on_removing()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        // A login shell (WSL starts one) reads ~/.bash_profile instead of ~/.profile, which is what reads ~/.bashrc.
        var profile = Path.Combine(_home, ".bash_profile");
        const string original = "export EDITOR=vim\n";
        File.WriteAllText(profile, original);

        Assert.Equal(0, Run("/bin/sh", "-s", _home, RemoteIntegration.Installer(Scripts)).Code);
        Assert.Single(File.ReadAllLines(profile), l => l.Contains(".termilly/termilly.sh"));

        Assert.Equal(0, Run("/bin/sh", Path.Combine(_home, ".termilly", "uninstall.sh"), _home).Code);
        Assert.Equal(original, File.ReadAllText(profile));
    }

    [Fact]
    public void A_fish_user_gets_a_conf_d_file_that_removing_takes_away()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var loader = Path.Combine(_home, ".config", "fish", "conf.d", "termilly.fish");
        Assert.Equal(0, Run("/bin/sh", "-s", _home, RemoteIntegration.Installer(Scripts), shell: Fish).Code);
        Assert.True(File.Exists(Path.Combine(_home, ".termilly", "termilly.fish")));
        Assert.Contains("source ~/.termilly/termilly.fish", File.ReadAllText(loader));

        Assert.Equal(0, Run("/bin/sh", Path.Combine(_home, ".termilly", "uninstall.sh"), _home).Code);
        Assert.False(File.Exists(loader));
        Assert.True(Directory.Exists(Path.GetDirectoryName(loader))); // the user's conf.d stays
    }

    [Fact]
    public void Removing_leaves_a_fish_file_of_the_users_own()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        Assert.Equal(0, Run("/bin/sh", "-s", _home, RemoteIntegration.Installer(Scripts), shell: Fish).Code);
        var loader = Path.Combine(_home, ".config", "fish", "conf.d", "termilly.fish");
        File.WriteAllText(loader, "set -g mine 1\n");
        Assert.Equal(0, Run("/bin/sh", Path.Combine(_home, ".termilly", "uninstall.sh"), _home).Code);
        Assert.Equal("set -g mine 1\n", File.ReadAllText(loader));
    }

    /// <summary>Runs <paramref name="input"/> in an interactive bash with the integration installed, in a terminal.</summary>
    [System.Runtime.Versioning.SupportedOSPlatform("linux")]
    private async Task<string> InTerminal(string input, string until, string? cwd = null, bool termilly = true, string shell = "/bin/bash")
    {
        Run("/bin/sh", "-s", _home, RemoteIntegration.Installer(Scripts), shell: shell);
        using var pty = StartShell(shell, cwd, termilly);
        await Type(pty, input);
        return await ReadUntil(pty, until);
    }

    /// <summary>
    /// An interactive <paramref name="shell"/> in a terminal, as sshd starts it: no TERM_PROGRAM (ssh doesn't pass it),
    /// and LC_TERMILLY only from Termilly.
    /// </summary>
    [System.Runtime.Versioning.SupportedOSPlatform("linux")]
    private Termilly.Pty.IPty StartShell(string shell, string? cwd = null, bool termilly = true)
    {
        var vars = new Dictionary<string, string>
        {
            ["HOME"] = _home, ["PATH"] = "/usr/local/bin:/usr/bin:/bin", ["TERM_PROGRAM"] = "", ["TMUX"] = "",
            [RemoteIntegration.Variable] = termilly ? "1" : "", ["SHELL"] = shell,
            ["XDG_CONFIG_HOME"] = Path.Combine(_home, ".config"),
        };
        return Termilly.Pty.PseudoTerminal.Start(new Termilly.Pty.PtyOptions($"{shell} -i", 200, 24, cwd ?? _home, vars));
    }

    private static async Task Type(Termilly.Pty.IPty pty, string text)
    {
        await pty.Input.WriteAsync(Encoding.UTF8.GetBytes(text));
        await pty.Input.FlushAsync();
    }

    /// <summary>A stand-in claude in ~/.local/bin that shows what it was started with.</summary>
    [System.Runtime.Versioning.SupportedOSPlatform("linux")]
    private string FakeClaude()
    {
        var bin = Directory.CreateDirectory(Path.Combine(_home, ".local", "bin")).FullName;
        var fake = Path.Combine(bin, "claude");
        File.WriteAllText(fake, "#!/bin/sh\necho \"args=[$*] tty=[$TERMILLY_TTY]\"\n");
        File.SetUnixFileMode(fake, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        return bin;
    }

    /// <summary>What <paramref name="pty"/> shows until <paramref name="until"/> (or 15 seconds).</summary>
    private static async Task<string> ReadUntil(Termilly.Pty.IPty pty, string until, StringBuilder? seen = null)
    {
        seen ??= new StringBuilder();
        var buffer = new byte[4096];
        using var cancel = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        try
        {
            while (!seen.ToString().Contains(until, StringComparison.Ordinal))
            {
                var read = await pty.Output.ReadAsync(buffer, cancel.Token);
                if (read == 0)
                {
                    break;
                }
                seen.Append(Encoding.UTF8.GetString(buffer, 0, read));
            }
        }
        catch (OperationCanceledException)
        {
        }
        return seen.ToString();
    }

    [Fact]
    public async Task A_remote_shell_reports_its_prompts_folder_and_repository()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists("/usr/bin/git"))
        {
            return;
        }
        var repo = Directory.CreateDirectory(Path.Combine(_home, "proj")).FullName;
        Run("/usr/bin/git", "init -q -b main", _home, cwd: repo);
        File.WriteAllText(Path.Combine(repo, "a.txt"), "x");

        var seen = await InTerminal("false; echo done-$((2+2))\n", "done-4", repo);
        Assert.Contains("\e]633;P;TermillyRemote=", seen);
        Assert.Contains($"\e]633;P;TermillyGit=main|1|0|0||{repo}\a", seen);
        Assert.Contains($"\e]7;file://", seen);
        Assert.Contains("\e]133;A\a", seen);
        Assert.Contains("\e]633;E;false; echo done-$((2+2))\a", seen);
        Assert.Contains("\e]133;C\a", seen);
    }

    [Fact]
    public async Task Outside_Termilly_it_stays_quiet()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var seen = await InTerminal("echo done-$((2+2)); exit\n", "done-4", termilly: false);
        Assert.Contains("done-4", seen);
        Assert.DoesNotContain("Termilly", seen);
        Assert.DoesNotContain("\e]133;", seen);
    }

    [Fact]
    public async Task Claude_gets_the_hooks_and_the_terminal_to_report_to()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var bin = FakeClaude();

        // Its input a pipe, as in "git diff | claude -p review": the terminal is still found.
        var seen = await InTerminal($"PATH=\"{bin}:$PATH\"; echo x | claude -p hi; echo done-$((2+2))\n", "done-4");
        Assert.Matches(@"args=\[--settings \S+/\.termilly/claude-settings\.json -p hi\] tty=\[/dev/pts/\d+\]", seen);
    }

    [Fact]
    public async Task A_hook_without_a_terminal_reports_to_claudes()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists("/usr/bin/setsid"))
        {
            return;
        }
        // As Claude Code runs hooks: in a session of their own, where /dev/tty doesn't open.
        var seen = await InTerminal(
            "echo '{}' | TERMILLY_TTY=/dev/$(ps -o tty= -p $$ | tr -d ' ') setsid -w \"$HOME/.termilly/termilly-hook.sh\" hook 1 Stop; echo done-$((2+2))\n", "done-4");
        Assert.True(seen.Contains("\e]1337;TermillyHook=1;Stop;", StringComparison.Ordinal), seen.Replace("\e", "<ESC>"));
    }

    [Fact]
    public async Task The_remote_hook_reports_through_the_terminal()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists("/usr/bin/python3"))
        {
            return;
        }
        var payload = """{"session_id":"abc","tool_name":"Bash","tool_input":{"command":"git status --short","description":"x"},"cwd":"/srv/app"}""";
        File.WriteAllText(Path.Combine(_home, "payload.json"), payload);
        var seen = await InTerminal("\"$HOME/.termilly/termilly-hook.sh\" hook 1 PreToolUse < \"$HOME/payload.json\"; echo done-$((2+2))\n", "done-4");

        var m = System.Text.RegularExpressions.Regex.Match(seen, "\e\\]1337;TermillyHook=1;PreToolUse;([A-Za-z0-9+/=]+)\a");
        Assert.True(m.Success, seen);
        var e = AgentHooks.ParseRemote("tab", "PreToolUse", m.Groups[1].Value)!;
        Assert.Equal("abc", e.Session);
        Assert.Equal("Bash", e.Tool);
        Assert.Equal("git", e.Target);
        // Only the first word of a command leaves the server, never the command.
        Assert.DoesNotContain("status --short", Encoding.UTF8.GetString(Convert.FromBase64String(m.Groups[1].Value)));
    }

    // ---- fish ----

    [Fact]
    public async Task A_remote_fish_reports_its_version_folder_and_repository()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists(Fish) || !File.Exists("/usr/bin/git"))
        {
            return;
        }
        var repo = Directory.CreateDirectory(Path.Combine(_home, "proj")).FullName;
        Run("/usr/bin/git", "init -q -b main", _home, cwd: repo);
        File.WriteAllText(Path.Combine(repo, "a.txt"), "x");

        var seen = await InTerminal("echo done-(math 2 + 2)\n", "done-4", repo, shell: Fish);
        Assert.Contains($"\e]633;P;TermillyRemote={RemoteIntegration.VersionIn(Scripts)}\a", seen);
        Assert.Contains($"\e]633;P;TermillyGit=main|1|0|0||{repo}\a", seen);
        Assert.Contains($"{repo}\a", seen[seen.IndexOf("\e]7;file://", StringComparison.Ordinal)..]);
    }

    [Fact]
    public async Task Outside_Termilly_fish_stays_quiet()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists(Fish))
        {
            return;
        }
        var seen = await InTerminal("echo done-(math 2 + 2); exit\n", "done-4", termilly: false, shell: Fish);
        Assert.Contains("done-4", seen);
        Assert.DoesNotContain("Termilly", seen);
    }

    [Fact]
    public async Task Claude_in_fish_gets_the_hooks_and_the_terminal_to_report_to()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists(Fish))
        {
            return;
        }
        var bin = FakeClaude();
        var seen = await InTerminal($"set -gx PATH {bin} $PATH; echo x | claude -p hi; echo done-(math 2 + 2)\n", "done-4", shell: Fish);
        Assert.Matches(@"args=\[--settings \S+/\.termilly/claude-settings\.json -p hi\] tty=\[/dev/pts/\d+\]", seen);
    }

    [Theory]
    [InlineData("/bin/bash")]
    [InlineData(Fish)]
    public async Task The_install_line_installs_and_loads_the_integration_in_bash_and_fish(string shell)
    {
        if (!OperatingSystem.IsLinux() || !File.Exists(shell))
        {
            return;
        }
        // The shell's own startup files stay out of it: the line loads the integration into the shell it's typed in.
        using var pty = StartShell(shell);
        var payload = RemoteIntegration.Payload(Scripts);
        await Type(pty, RemoteIntegration.InstallCommand(payload.Length) + "\n");
        var seen = new StringBuilder();
        await ReadUntil(pty, "\e]633;P;TermillyReady\a", seen); // the sequence, not the typed line's echo
        await Type(pty, payload);
        await Type(pty, $"echo done-{(shell == Fish ? "(math 2 + 2)" : "$((2+2))")}\n");
        var output = await ReadUntil(pty, "done-4", seen);

        Assert.Contains("Termilly is set up on this host.", output);
        Assert.Contains($"\e]633;P;TermillyRemote={RemoteIntegration.VersionIn(Scripts)}", output);
        Assert.DoesNotContain("Unsupported", output); // fish's error for the sh-only syntax the line once had
    }

    // ---- The status line on a server ----

    [Fact]
    public void A_remote_status_line_keeps_its_figures_and_its_cost_is_bounded()
    {
        if (!OperatingSystem.IsLinux())
        {
            return; // the Windows build's own copy: Termilly.Desktop.Tests
        }
        // Limits, context and cost are this terminal's own Claude's, wherever it runs: they stay (files and folders don't).
        var sent = Base64("""{"session":"s1","model":"claude-opus-5-5","effort":"max","limits":{"fiveHour":{"used":23.5,"resetsAt":1738425600}},"context":{"used":8,"size":200000,"tokens":15500},"cost":{"usd":0.5,"durationMs":45000},"cwd":"/srv"}""");
        var e = AgentHooks.ParseRemote("tab-1", "StatusLine", sent)!;
        Assert.Equal(new PlanWindow(23.5, 1738425600), e.Status!.Limits!.FiveHour);
        Assert.Equal(new ContextFigures(8, 200_000, 15_500), e.Status.Context);
        Assert.Equal(new ClaudeCost(0.5, 45000), e.Status.Cost);
        Assert.Equal("claude-opus-5-5", e.Status.Model);
        Assert.Equal("max", e.Status.Effort);
        Assert.Null(e.Cwd);

        // Anything printed in the terminal can send this: a cost goes into the day's totals, so it's kept in bounds.
        var negative = AgentHooks.ParseRemote("t", "StatusLine", Base64("""{"cost":{"usd":-50,"durationMs":-1}}"""))!;
        Assert.Equal(new ClaudeCost(0, 0), negative.Status!.Cost);
        var huge = AgentHooks.ParseRemote("t", "StatusLine", Base64("""{"cost":{"usd":1e300}}"""))!;
        Assert.True(huge.Status!.Cost!.Usd <= 100_000);
    }

    [Fact]
    public void A_server_gets_the_status_line_and_a_file_without_it()
    {
        if (!OperatingSystem.IsLinux())
        {
            return;
        }
        var line = JsonNode.Parse(ClaudeHookSettings.ForRemote())!["statusLine"]!;
        Assert.Equal($"\"$HOME/.termilly/termilly-hook.sh\" statusline {AgentHooks.Version}", line["command"]!.GetValue<string>());
        var hooksOnly = JsonNode.Parse(ClaudeHookSettings.ForRemote(statusLine: false))!;
        Assert.Null(hooksOnly["statusLine"]);
        Assert.NotNull(hooksOnly["hooks"]?["Stop"]);

        Assert.Equal(0, Run("/bin/sh", "-s", _home, RemoteIntegration.Installer(Scripts)).Code);
        Assert.NotNull(JsonNode.Parse(File.ReadAllText(Path.Combine(_home, ".termilly", "claude-settings.json")))!["statusLine"]);
        Assert.Null(JsonNode.Parse(File.ReadAllText(Path.Combine(_home, ".termilly", "claude-hooks.json")))!["statusLine"]);
    }

    [Fact]
    public async Task A_started_session_reports_its_account_but_never_the_email()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists("/usr/bin/python3"))
        {
            return;
        }
        // A stand-in claude answering `claude auth status --json` as Claude Code 2.x does.
        var bin = Directory.CreateDirectory(Path.Combine(_home, "bin")).FullName;
        var fake = Path.Combine(bin, "claude");
        File.WriteAllText(fake, """
            #!/bin/sh
            [ "$1 $2 $3" = "auth status --json" ] || exit 1
            echo '{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"firstParty","email":"me@example.com","orgId":"a95fb640-86c9-4af8-9432-a0e406a8cbfa","orgName":"me@example.com Organization","subscriptionType":"max"}'
            """.Replace("\r", "", StringComparison.Ordinal));
        File.SetUnixFileMode(fake, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        File.WriteAllText(Path.Combine(_home, "start.json"), """{"session_id":"abc","source":"startup","cwd":"/srv/app"}""");
        var seen = await InTerminal(
            $"PATH=\"{bin}:$PATH\" TERMILLY_TTY=$(tty) \"$HOME/.termilly/termilly-hook.sh\" hook 1 SessionStart < \"$HOME/start.json\"; sleep 2; echo done-$((2+2))\n",
            "done-4");

        var m = System.Text.RegularExpressions.Regex.Match(seen, "\e\\]1337;TermillyHook=1;Account;([A-Za-z0-9+/=]+)\a");
        Assert.True(m.Success, seen.Replace("\e", "<ESC>"));
        Assert.DoesNotContain("example.com", Encoding.UTF8.GetString(Convert.FromBase64String(m.Groups[1].Value)));
        var e = AgentHooks.ParseRemote("tab", "Account", m.Groups[1].Value)!;
        Assert.Equal("abc", e.Session);
        Assert.Equal("a95fb640-86c9-4af8-9432-a0e406a8cbfa", e.Account!.Org);
        Assert.Equal(("plan", "max"), (e.Account.Billing, e.Account.Plan));
        Assert.Contains($"@{Environment.MachineName}", e.Account.Machine, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task The_remote_status_line_reports_through_the_terminal_and_shows_the_users_own()
    {
        if (!OperatingSystem.IsLinux() || !File.Exists("/usr/bin/python3"))
        {
            return;
        }
        // The user's own status line, which keeps showing: Termilly's runs it and prints what it prints.
        var claude = Directory.CreateDirectory(Path.Combine(_home, ".claude")).FullName;
        File.WriteAllText(Path.Combine(claude, "settings.json"), """{ "statusLine": { "type": "command", "command": "cat >/dev/null; echo my-line-$((40+2))" } }""");
        const string payload = """
            {"session_id":"abc","transcript_path":"/home/me/secret.jsonl","model":{"id":"claude-opus-5-5","display_name":"Opus"},"effort":{"level":"high"},
             "rate_limits":{"five_hour":{"used_percentage":23.5,"resets_at":1738425600},"seven_day":{"used_percentage":41.2,"resets_at":1738857600}},
             "context_window":{"used_percentage":8,"context_window_size":200000,"total_input_tokens":15500},
             "cost":{"total_cost_usd":0.0123,"total_duration_ms":45000}}
            """;
        File.WriteAllText(Path.Combine(_home, "status.json"), payload.Replace("\n", " ", StringComparison.Ordinal));
        var seen = await InTerminal(
            "env -u CLAUDE_CONFIG_DIR TERMILLY_TTY=$(tty) \"$HOME/.termilly/termilly-hook.sh\" statusline 1 < \"$HOME/status.json\"; echo done-$((2+2))\n", "done-4");

        Assert.Contains("my-line-42", seen);
        var m = System.Text.RegularExpressions.Regex.Match(seen, "\e\\]1337;TermillyHook=1;StatusLine;([A-Za-z0-9+/=]+)\a");
        Assert.True(m.Success, seen.Replace("\e", "<ESC>"));
        Assert.DoesNotContain("secret", Encoding.UTF8.GetString(Convert.FromBase64String(m.Groups[1].Value)));
        var e = AgentHooks.ParseRemote("tab", "StatusLine", m.Groups[1].Value)!;
        Assert.Equal("abc", e.Session);
        Assert.Equal(new PlanLimits(new PlanWindow(23.5, 1738425600), new PlanWindow(41.2, 1738857600)), e.Status!.Limits);
        Assert.Equal(new ContextFigures(8, 200_000, 15_500), e.Status.Context);
        Assert.Equal(0.0123, e.Status.Cost!.Usd);
        Assert.Equal("claude-opus-5-5", e.Status.Model);
        Assert.Equal("high", e.Status.Effort);
    }
}
