using System.IO;
using Termilly.Pty;

namespace Termilly.Desktop.Tests;

public sealed class SessionProfileTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public SessionProfileTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    // ---- ~/.ssh/config ----

    [Fact]
    public void Concrete_host_aliases_are_listed_with_user_and_host_name()
    {
        var hosts = SshConfig.Parse("""
            # personal
            Host dev-linux
                HostName 10.0.0.5
                User alex

            Host prod-web-01 prod-web-02
              HostName=web.example.com
              User deploy   # trailing comment
            """);

        Assert.Equal(["dev-linux", "prod-web-01", "prod-web-02"], hosts.Select(h => h.Alias));
        Assert.Equal(new SshHost("dev-linux", "10.0.0.5", "alex"), hosts[0]);
        Assert.Equal(new SshHost("prod-web-02", "web.example.com", "deploy"), hosts[2]);
    }

    [Fact]
    public void Patterns_negations_and_match_blocks_are_not_hosts()
    {
        var hosts = SshConfig.Parse("""
            Host *
              ServerAliveInterval 30
            Host *.internal bastion? !skip real
              User ops
            Match host builder
              User ci
            Host "quoted alias"
            """);

        // "quoted alias" has a space, so it can't go on a command line as is.
        Assert.Equal(["real"], hosts.Select(h => h.Alias));
        Assert.Equal("ops", hosts[0].User);
    }

    [Fact]
    public void Settings_after_match_do_not_leak_into_the_previous_host()
    {
        var hosts = SshConfig.Parse("Host a\nMatch all\n  User root\n");
        Assert.Null(hosts.Single().User);
    }

    [Fact]
    public void Include_is_followed_relative_to_the_ssh_folder_and_first_mention_wins()
    {
        Directory.CreateDirectory(Path.Combine(_dir, "config.d"));
        File.WriteAllText(Path.Combine(_dir, "config.d", "work.conf"), "Host work-db\n  HostName db.work\nHost home\n  User other\n");
        File.WriteAllText(Path.Combine(_dir, "config"), "Host home\n  User me\nInclude config.d/*.conf\n");

        var hosts = SshConfig.Read(Path.Combine(_dir, "config"));

        Assert.Equal(["home", "work-db"], hosts.Select(h => h.Alias));
        Assert.Equal("me", hosts[0].User);
        Assert.Equal("db.work", hosts[1].HostName);
    }

    [Fact]
    public void Include_loops_stop()
    {
        File.WriteAllText(Path.Combine(_dir, "config"), "Host a\nInclude config\n");
        Assert.Single(SshConfig.Read(Path.Combine(_dir, "config")));
    }

    [Fact]
    public void A_missing_config_has_no_hosts() =>
        Assert.Empty(SshConfig.Read(Path.Combine(_dir, "nope")));

    [Fact]
    public void Production_hosts_start_tagged_prod_and_open_with_ssh()
    {
        File.WriteAllText(Path.Combine(_dir, "config"), "Host api-prod\nHost product-site\nHost db\n  HostName db.production.example\n");

        var profiles = SessionProfiles.SshHosts(Path.Combine(_dir, "config"), []).ToList();
        if (profiles.Count == 0)
        {
            return; // no ssh.exe on this machine: the provider rightly lists nothing
        }

        Assert.Equal(["prod"], profiles.Single(p => p.Name == "api-prod").Tags);
        Assert.Null(profiles.Single(p => p.Name == "product-site").Tags);
        Assert.Equal(["prod"], profiles.Single(p => p.Name == "db").Tags);
        Assert.Equal("ssh.exe api-prod", profiles[0].CommandLine);
        Assert.All(profiles, p => Assert.Equal(ProfileSources.Ssh, p.Source));
    }

    // ---- Custom profiles ----

    [Fact]
    public void Custom_profiles_are_cleaned_up_when_settings_load()
    {
        var settings = new AppSettings
        {
            Shells = new()
            {
                Profiles =
                [
                    new CustomProfile("custom-1", "  API  ", " npm run dev ", "  ", new Dictionary<string, string> { ["NODE_ENV"] = "dev", ["BAD=NAME"] = "x" }, [" prod ", "", "prod"], "nonsense"),
                    new CustomProfile("custom-1", "Duplicate id", "cmd.exe"),
                    new CustomProfile("custom-2", "", "cmd.exe"),
                    new CustomProfile("custom-3", "No command", " "),
                ],
            },
        }.Normalize();

        var profile = Assert.Single(settings.Shells.Profiles!);
        Assert.Equal("API", profile.Name);
        Assert.Equal("npm run dev", profile.CommandLine);
        Assert.Null(profile.WorkingDirectory);
        Assert.Equal(["NODE_ENV"], profile.Environment!.Keys);
        Assert.Equal(["prod"], profile.Tags);
        Assert.Equal("custom", profile.Icon);
    }

    [Fact]
    public void Custom_profiles_come_after_the_detected_shells_and_keep_their_settings()
    {
        var settings = new AppSettings { Shells = new() { Profiles = [new CustomProfile("custom-x", "Tests", "cmd.exe /k npm test", @"C:\dev", new Dictionary<string, string> { ["CI"] = "1" }, ["dev"])] } };

        var profiles = SessionProfiles.Detect(settings, Path.Combine(_dir, "no-ssh-config"));

        var custom = profiles.Single(p => p.Source == ProfileSources.Custom);
        Assert.True(profiles.ToList().IndexOf(custom) > profiles.ToList().FindLastIndex(p => p.Source == ProfileSources.Local));
        Assert.Equal(@"C:\dev", custom.WorkingDirectory);
        Assert.Equal("1", custom.Environment!["CI"]);
        Assert.Equal(["dev"], custom.Tags);
    }

    // ---- What every terminal starts with ----

    [Fact]
    public void Terminals_identify_as_termilly_and_unlock_progress_reports()
    {
        var shell = new SessionProfile("pwsh", "PowerShell", "", "powershell", "pwsh.exe", ProfileSources.Local);
        var vars = SessionLaunch.EnvironmentFor(shell, "1.2.3");

        Assert.Equal("ON", vars["ConEmuANSI"]);          // Claude Code sends OSC 9;4 only to terminals it knows
        Assert.Equal("Termilly", vars["TERM_PROGRAM"]);
        Assert.Equal("1.2.3", vars["TERM_PROGRAM_VERSION"]);
        Assert.Equal("", vars["WT_SESSION"]);             // empty removes it: an inherited one would be wrong here
        Assert.Equal("", vars["WT_PROFILE_ID"]);
    }

    [Fact]
    public void A_profiles_own_variables_win()
    {
        var custom = new SessionProfile("c", "Custom", "", "custom", "cmd.exe", ProfileSources.Custom,
            Environment: new Dictionary<string, string> { ["conemuansi"] = "OFF", ["NODE_ENV"] = "dev" });
        var vars = SessionLaunch.EnvironmentFor(custom, null);

        Assert.Equal("OFF", vars["ConEmuANSI"]);
        Assert.Equal("dev", vars["NODE_ENV"]);
    }

    // ---- Appearance settings ----

    [Theory]
    [InlineData("grayscale", "grayscale")]
    [InlineData("cleartype", "cleartype")]
    [InlineData("subpixel", "grayscale")]
    public void Text_smoothing_falls_back_to_greyscale(string stored, string expected) =>
        Assert.Equal(expected, new AppSettings { Terminal = new() { TextSmoothing = stored } }.Normalize().Terminal.TextSmoothing);

    [Theory]
    [InlineData(null, null)]
    [InlineData("   ", null)]
    [InlineData(" Inter ", "Inter")]
    public void App_font_is_trimmed_and_blank_means_the_windows_default(string? stored, string? expected) =>
        Assert.Equal(expected, new AppSettings { Interface = new() { Font = stored } }.Normalize().Interface.Font);

    [Fact]
    public void Installed_fonts_include_the_monospace_ones()
    {
        var (all, monospace, realBold) = new WindowsFonts().Read();
        Assert.NotEmpty(monospace);
        Assert.All(monospace, font => Assert.Contains(font, all));
        Assert.All(realBold, font => Assert.Contains(font, monospace));
        Assert.True(all.Count > monospace.Count);
        // Consolas ships with Windows with a bold file (consolab.ttf).
        if (monospace.Contains("Consolas"))
        {
            Assert.Contains("Consolas", realBold);
        }
    }

    [Fact]
    public void A_font_installed_without_its_bold_file_does_not_count_as_real_bold()
    {
        var (_, monospace, realBold) = new WindowsFonts().Read();
        // Only meaningful where Ubuntu Mono is installed as the regular file alone (as on the dev machine).
        string[] dirs =
        [
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "Windows", "Fonts"),
            Environment.GetFolderPath(Environment.SpecialFolder.Fonts),
        ];
        var files = dirs.Where(Directory.Exists).SelectMany(dir => Directory.GetFiles(dir, "UbuntuMono-*")).ToList();
        if (monospace.Contains("Ubuntu Mono") && files.All(f => f.EndsWith("-Regular.ttf", StringComparison.OrdinalIgnoreCase)))
        {
            Assert.DoesNotContain("Ubuntu Mono", realBold);
        }
    }

    // ---- Environment block ----

    [Fact]
    public void Environment_block_overrides_adds_and_removes_variables()
    {
        Environment.SetEnvironmentVariable("TERMILLY_TEST_KEEP", "kept");
        Environment.SetEnvironmentVariable("TERMILLY_TEST_DROP", "dropped");

        var block = EnvironmentBlock.Build(new Dictionary<string, string>
        {
            ["termilly_test_keep"] = "changed", // names match without regard to case
            ["TERMILLY_TEST_NEW"] = "a=b",
            ["TERMILLY_TEST_DROP"] = "",
        });
        var vars = block.TrimEnd('\0').Split('\0');

        Assert.EndsWith("\0\0", block);
        Assert.Contains("TERMILLY_TEST_KEEP=changed", vars);
        Assert.Contains("TERMILLY_TEST_NEW=a=b", vars);
        Assert.DoesNotContain(vars, v => v.StartsWith("TERMILLY_TEST_DROP", StringComparison.OrdinalIgnoreCase));
        Assert.Single(vars, v => v.StartsWith("TERMILLY_TEST_KEEP", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(vars.OrderBy(v => v.Split('=')[0], StringComparer.OrdinalIgnoreCase), vars);
    }

    // ---- PowerShell 7 and Windows PowerShell ----

    [Fact]
    public void PowerShell_7_and_Windows_PowerShell_are_both_listed_7_first()
    {
        var shells = SessionProfiles.WindowsPowerShells(new PwshFound("pwsh.exe", OnPath: true)).ToList();

        Assert.Equal(["pwsh", "powershell"], shells.Select(s => s.Id));
        Assert.Equal(["PowerShell", "Windows PowerShell"], shells.Select(s => s.Name));
        Assert.Equal(["pwsh.exe -NoLogo", "powershell.exe -NoLogo"], shells.Select(s => s.CommandLine));
        // PowerShell 7 has its own badge, and runs as PowerShell: its integration and quoting are PowerShell's.
        Assert.Equal([ProfileIcons.Pwsh, ProfileIcons.PowerShell], shells.Select(s => s.Icon));
        Assert.All(shells, s => Assert.Equal(ProfileIcons.PowerShell, s.Shell));
    }

    [Fact]
    public void Without_PowerShell_7_only_Windows_PowerShell_is_listed()
    {
        Assert.Equal(["powershell"], SessionProfiles.WindowsPowerShells(null).Select(s => s.Id));
    }

    [Fact]
    public void PowerShell_7_not_on_path_starts_from_where_it_is_installed()
    {
        var shell = SessionProfiles.WindowsPowerShells(new PwshFound(@"C:\Program Files\PowerShell\7\pwsh.exe", OnPath: false)).First();
        Assert.Equal("\"C:\\Program Files\\PowerShell\\7\\pwsh.exe\" -NoLogo", shell.CommandLine);
    }

    [Fact]
    public void PowerShell_7_is_found_on_path_first()
    {
        var bin = Directory.CreateDirectory(Path.Combine(_dir, "bin")).FullName;
        File.WriteAllText(Path.Combine(bin, "pwsh.exe"), "");
        var installed = Path.Combine(_dir, "installed", "pwsh.exe");

        Assert.Equal(new PwshFound(Path.Combine(bin, "pwsh.exe"), OnPath: true), SessionProfiles.FindPwsh(bin, [installed]));
        // Found on PATH, the install folders aren't looked through at all (one may not be readable).
        Assert.Equal(new PwshFound(Path.Combine(bin, "pwsh.exe"), OnPath: true), SessionProfiles.FindPwsh(bin, Unreadable()));

        static IEnumerable<string> Unreadable()
        {
            throw new UnauthorizedAccessException();
#pragma warning disable CS0162 // an iterator needs a yield
            yield break;
#pragma warning restore CS0162
        }
    }

    [Fact]
    public void PowerShell_7_not_on_path_is_found_where_installers_put_it()
    {
        var installed = Path.Combine(Directory.CreateDirectory(Path.Combine(_dir, "installed")).FullName, "pwsh.exe");
        File.WriteAllText(installed, "");

        Assert.Equal(new PwshFound(installed, OnPath: false), SessionProfiles.FindPwsh(Path.Combine(_dir, "empty"), [Path.Combine(_dir, "nope", "pwsh.exe"), installed]));
        Assert.Null(SessionProfiles.FindPwsh("", [Path.Combine(_dir, "nope", "pwsh.exe")]));
    }

    [Fact]
    public void Program_files_versions_go_newest_first_and_previews_last()
    {
        var root = Path.Combine(_dir, "PowerShell");
        foreach (var version in new[] { "6", "7", "7-preview", "10", "notes" })
        {
            Directory.CreateDirectory(Path.Combine(root, version));
        }

        Assert.Equal(
            ["10", "7", "6", "7-preview"],
            SessionProfiles.InstalledPwsh(root).Select(p => Path.GetFileName(Path.GetDirectoryName(p))));
    }

    // ---- Shell integration ----

    [Fact]
    public void PowerShell_loads_the_integration_script_after_the_users_profile()
    {
        var script = Path.Combine(_dir, "it's", "termilly.ps1");
        Directory.CreateDirectory(Path.GetDirectoryName(script)!);
        File.WriteAllText(script, "");
        var pwsh = new SessionProfile("pwsh", "PowerShell", "", "powershell", "pwsh.exe -NoLogo", ProfileSources.Local);

        var (commandLine, vars) = SessionLaunch.WithShellIntegration(pwsh, new Dictionary<string, string>(), script);

        Assert.Equal($"pwsh.exe -NoLogo -NoExit -Command \". ([scriptblock]::Create([IO.File]::ReadAllText('{script.Replace("'", "''")}')))\"", commandLine);
        Assert.Equal("1", vars["TERMILLY_SHELL_INTEGRATION"]);
    }

    [Fact]
    public void Claude_Code_runs_in_its_shell_with_the_shells_integration_and_types_claude()
    {
        var script = Path.Combine(_dir, "termilly.ps1");
        File.WriteAllText(script, "");
        var claude = new SessionProfile("claude", "Claude Code", "claude in PowerShell", ProfileIcons.Claude, "pwsh.exe -NoLogo", ProfileSources.Local,
            StartCommand: "claude", ShellIcon: ProfileIcons.PowerShell);

        var (commandLine, vars) = SessionLaunch.WithShellIntegration(claude, new Dictionary<string, string>(), script);

        Assert.StartsWith("pwsh.exe -NoLogo -NoExit -Command", commandLine);
        Assert.Equal("1", vars["TERMILLY_SHELL_INTEGRATION"]);
        Assert.Equal(ProfileIcons.PowerShell, claude.Shell);
    }

    [Fact]
    public void Claude_is_found_on_path_but_not_a_termillys_own_shim()
    {
        var shim = Directory.CreateDirectory(Path.Combine(_dir, "agent")).FullName;
        var real = Directory.CreateDirectory(Path.Combine(_dir, "bin")).FullName;
        var name = OperatingSystem.IsWindows() ? "claude.exe" : "claude";
        Program(Path.Combine(shim, name));
        Program(Path.Combine(shim, OperatingSystem.IsWindows() ? "termilly-hook.exe" : "termilly-hook"));
        Program(Path.Combine(real, name));

        Assert.Equal(Path.Combine(real, name), SessionProfiles.FindAgent("claude", string.Join(Path.PathSeparator, shim, real)));
        Assert.Null(SessionProfiles.FindAgent("claude", shim));
    }

    [Fact]
    public void Codex_from_npm_is_found_and_offered_only_when_installed()
    {
        var shim = Directory.CreateDirectory(Path.Combine(_dir, "agent")).FullName;
        var npm = Directory.CreateDirectory(Path.Combine(_dir, "npm")).FullName;
        Program(Path.Combine(shim, OperatingSystem.IsWindows() ? "codex.exe" : "codex"));
        Program(Path.Combine(shim, OperatingSystem.IsWindows() ? "termilly-hook.exe" : "termilly-hook"));
        Assert.Null(SessionProfiles.FindAgent("codex", shim));

        // npm puts codex.cmd (and a codex shell script beside it) in its folder on Windows, codex elsewhere.
        var codex = Path.Combine(npm, OperatingSystem.IsWindows() ? "codex.cmd" : "codex");
        Program(codex);
        Assert.Equal(codex, SessionProfiles.FindAgent("codex", string.Join(Path.PathSeparator, shim, npm)));
    }

    /// <summary>An empty program file: executable where that's a file's mode.</summary>
    private static void Program(string path)
    {
        File.WriteAllText(path, "");
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }
    }

    [Fact]
    public void The_integration_script_loads_where_running_scripts_is_disabled()
    {
        // A clean Windows: the Restricted policy refuses every .ps1 file, the integration has to load anyway.
        var script = Path.Combine(_dir, "it's", "termilly.ps1");
        Directory.CreateDirectory(Path.GetDirectoryName(script)!);
        File.WriteAllText(script, "function global:Get-TermillyLoaded { 'loaded' }");
        var start = new System.Diagnostics.ProcessStartInfo("powershell.exe")
        {
            ArgumentList = { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Restricted", "-Command",
                $"{SessionLaunch.PowerShellIntegrationCommand(script)}; Get-TermillyLoaded" },
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        using var process = System.Diagnostics.Process.Start(start)!;
        var output = process.StandardOutput.ReadToEnd() + process.StandardError.ReadToEnd();
        process.WaitForExit();

        Assert.Equal("loaded", output.Trim());
    }

    [Fact]
    public void Bash_gets_its_marks_through_the_environment_and_wsl_passes_them_on()
    {
        var bash = new SessionProfile("git-bash", "Git Bash", "", "bash", "bash.exe --login -i", ProfileSources.Local);
        var (commandLine, vars) = SessionLaunch.WithShellIntegration(bash, new Dictionary<string, string>());
        Assert.Equal("bash.exe --login -i", commandLine);
        Assert.Contains("133;C", vars["PS0"]);
        Assert.Contains("633;E;%s", vars["PS0"]); // bash reports the command line itself
        Assert.Contains("133;D", vars["PROMPT_COMMAND"]);
        // Quiet where Termilly's own integration is installed (a WSL distribution set up), which reports them itself.
        Assert.StartsWith("""$([ -n "${__termilly_loaded-}" ] || printf '\e]633;E;%s\a\e]133;C\a' "$(HISTTIMEFORMAT=""", vars["PS0"]);
        Assert.Contains("""[ -n "${__termilly_loaded-}" ] || { """, vars["PROMPT_COMMAND"]);
        Assert.Contains("""printf '\033]133;D;%s\007\033]133;A;shell=bash\007' "$__termilly_status"; """, vars["PROMPT_COMMAND"]);
        // The prompt's end, once, at the end of PS1, so autocomplete knows where the typed command starts.
        Assert.Contains("""[[ "$PS1" == *'\e]133;B\a'* ]] || PS1="$PS1"'\[\e]133;B\a\]'; }""", vars["PROMPT_COMMAND"]);
        // bash before 4.4 has no PS0: the first prompt sets a DEBUG trap that marks commands instead; a prompt arms it.
        // How it marks is Old_bash_marks_each_typed_command_once below.
        Assert.Contains("-lt 404", vars["PROMPT_COMMAND"]);
        Assert.EndsWith("""__termilly_wait $LINENO ;; esac; }""", vars["PROMPT_COMMAND"]);

        var wsl = new SessionProfile("wsl-ubuntu", "Ubuntu", "", "wsl", "wsl.exe -d Ubuntu", ProfileSources.Wsl);
        var (_, wslVars) = SessionLaunch.WithShellIntegration(wsl, new Dictionary<string, string> { ["WSLENV"] = "FOO/p:PS0/u" });
        Assert.Equal("FOO/p:PS0/u:PROMPT_COMMAND/u", wslVars["WSLENV"]);
    }

    /// <summary>Git for Windows' bash, which runs the bash before 4.4 fallback when told it's older.</summary>
    private static readonly string GitBash = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Git", "bin", "bash.exe");

    [Fact]
    public async Task Bash_with_ps0_runs_the_prompt_under_set_u()
    {
        if (!File.Exists(GitBash))
        {
            return; // nothing to run it with
        }
        var bash = new SessionProfile("git-bash", "Git Bash", "", "bash", "bash.exe -i", ProfileSources.Local);
        var (_, vars) = SessionLaunch.WithShellIntegration(bash, new Dictionary<string, string>());
        // set -u turned on, and a prompt tool's part after Termilly's, which has to keep running.
        var output = await RunBashAsync(vars["PROMPT_COMMAND"] + "; echo hook-ran", "set -u\n\necho done\n", ps0: vars["PS0"]);

        Assert.DoesNotMatch(@"__termilly\w*: unbound", output);
        Assert.Contains("hook-ran", output, StringComparison.Ordinal);
        Assert.Contains("\u001b]633;E;echo done\u0007", output, StringComparison.Ordinal);
    }

    /// <summary>
    /// What interactive Git Bash prints for <paramref name="typed"/>, with Termilly's prompt variables and the rc file
    /// the cases share (two functions, ignoreboth).
    /// </summary>
    private async Task<string> RunBashAsync(string promptCommand, string typed, string? ps0 = null)
    {
        var rc = Path.Combine(_dir, "rc");
        File.WriteAllText(rc, "PS1='P> '\np1() { :; }\np2() { :; }\nHISTCONTROL=ignoreboth\n");
        var start = new System.Diagnostics.ProcessStartInfo(GitBash)
        {
            ArgumentList = { "--noprofile", "--rcfile", rc, "-i" },
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            Environment =
            {
                ["PROMPT_COMMAND"] = promptCommand,
                ["HISTFILE"] = Path.Combine(_dir, "history"),
            },
        };
        if (ps0 is not null)
        {
            start.Environment["PS0"] = ps0;
        }
        using var process = System.Diagnostics.Process.Start(start)!;
        process.StandardInput.Write(typed + "exit\n");
        process.StandardInput.Close();
        var error = process.StandardError.ReadToEndAsync();
        var output = await process.StandardOutput.ReadToEndAsync() + await error;
        await process.WaitForExitAsync();
        return output;
    }

    /// <summary>The prompt-tool parts the cases add to PROMPT_COMMAND around Termilly's (a placeholder for it).</summary>
    private const string Ours = "{termilly}";

    [Theory]
    // A prompt tool's parts, after Termilly's or before it, in each form bash takes: an empty Enter marks nothing.
    [InlineData("{termilly}; p1", "\necho a\n", "echo a")]
    [InlineData("{termilly};  p1", "\necho a\n", "echo a")]
    [InlineData("{termilly}; p1 && p2", "\necho a\n", "echo a")]
    [InlineData("{termilly}\np1\np2", "\necho a\n", "echo a")]
    [InlineData("p1 && p2; {termilly}", "\necho a\n", "echo a")]
    // Ones bash prints back otherwise than written (spacing), or with a ';' quoted.
    [InlineData("{termilly}; :  hi", "\necho a\n", "echo a")]
    [InlineData(":  hi; {termilly}", "\necho a\n", "echo a")]
    [InlineData("{termilly}; printf '%s;' x", "\necho a\n", "echo a")]
    [InlineData("printf '%s;' x; {termilly}", "\necho a\n", "echo a")]
    // Added while the shell runs, after Termilly's end: the prompt then doesn't wait, the next ones do.
    [InlineData("{termilly}", "PROMPT_COMMAND=\"$PROMPT_COMMAND; p1\"\n\necho a\n", "PROMPT_COMMAND=\"$PROMPT_COMMAND; p1\"|echo a")]
    [InlineData("{termilly}", "PROMPT_COMMAND=\"$PROMPT_COMMAND\"$'\\n'p1\n\necho a\n", "PROMPT_COMMAND=\"$PROMPT_COMMAND\"$'\\n'p1|echo a")]
    // A part that puts another before Termilly's, at the first prompt.
    [InlineData("{termilly}; [ -n \"$x\" ] || { x=1; PROMPT_COMMAND=\"p1; $PROMPT_COMMAND\"; }", "\n\necho a\n", "echo a")]
    // set -e: a failed command before the prompt doesn't end the shell; set -T: PS1's $(...) isn't a command.
    [InlineData("{termilly}", "set -e\nfalse && :\necho a\n", "set -e|false && :|echo a")]
    [InlineData("{termilly}", "set -T\nPS1='$(echo P)> '\n\necho a\n", "set -T|PS1='$(echo P)> '|echo a")]
    [InlineData("{termilly}; f() { :; :; }; f", "set -T\n\necho a\n", "set -T|echo a")]
    // Typed, a command run in a subshell is marked when the trap reaches it (set -T).
    [InlineData("{termilly}", "set -T\n(echo sub)\n", "set -T|(echo sub)")]
    // set -u: nothing of Termilly's is unset.
    [InlineData("{termilly}", "set -u\necho a\n", "set -u|echo a")]
    // Typed, a command is marked even when a prompt tool runs one of the same name, typed again too.
    [InlineData("{termilly}; p1", "p1\n", "p1")]
    [InlineData("{termilly}; :", ":\n:\n", ":|:")]
    [InlineData(":; {termilly}", ":\n\necho a\n", ":|echo a")]
    // Commands kept out of the history (ignoreboth): the same again, as bash prints it back, and one after a space.
    [InlineData("{termilly}", "echo a\necho a\n", "echo a|echo a")]
    [InlineData("{termilly}", "echo  a\necho  a\n", "echo  a|echo a")]
    [InlineData("{termilly}", "echo a\n echo hidden\n", "echo a|echo hidden")]
    [InlineData("{termilly}", "echo a\n\necho b\n", "echo a|echo b")]
    public async Task Old_bash_marks_each_typed_command_once(string promptCommand, string typed, string marked)
    {
        if (!File.Exists(GitBash))
        {
            return; // nothing to run it with
        }
        var bash = new SessionProfile("git-bash", "Git Bash", "", "bash", "bash.exe -i", ProfileSources.Local);
        var (_, vars) = SessionLaunch.WithShellIntegration(bash, new Dictionary<string, string>());
        var ours = vars["PROMPT_COMMAND"].Replace("-lt 404", "-lt 9999", StringComparison.Ordinal);
        var output = await RunBashAsync(promptCommand.Replace(Ours, ours, StringComparison.Ordinal), typed);

        var marks = System.Text.RegularExpressions.Regex.Matches(output, "\u001b\\]633;E;([^\u0007]*)\u0007")
            .Select(m => m.Groups[1].Value).Where(m => m != "exit");
        Assert.Equal(marked, string.Join('|', marks));
    }

    [Fact]
    public void Zsh_starts_with_termillys_startup_files_and_keeps_the_users_folder()
    {
        var zsh = new SessionProfile("zsh", "zsh", "/bin/zsh", "bash", "/bin/zsh -l", ProfileSources.Local);
        var (commandLine, vars) = SessionLaunch.WithShellIntegration(zsh, new Dictionary<string, string> { ["ZDOTDIR"] = "/home/me/.config/zsh" });
        Assert.Equal("/bin/zsh -l", commandLine);
        Assert.Equal(SessionLaunch.ZshFolder, vars["ZDOTDIR"]);
        Assert.Equal("/home/me/.config/zsh", vars["TERMILLY_USER_ZDOTDIR"]);
        Assert.False(vars.ContainsKey("PROMPT_COMMAND")); // zsh doesn't read bash's
        Assert.True(File.Exists(Path.Combine(SessionLaunch.ZshFolder, ".zshrc")));
    }

    [Fact]
    public void Claude_code_in_zsh_starts_with_zshs_integration()
    {
        // Its integration puts the claude shim back first on PATH at each prompt: a ~/.zshrc putting ~/.local/bin first
        // otherwise starts the real claude, without Termilly's hooks.
        var claude = new SessionProfile("claude", "Claude Code", "claude in zsh", "claude", "/bin/zsh -l", ProfileSources.Local,
            StartCommand: "claude", ShellIcon: "bash", ShellId: "zsh");
        var (commandLine, vars) = SessionLaunch.WithShellIntegration(claude, new Dictionary<string, string>());
        Assert.Equal("/bin/zsh -l", commandLine);
        Assert.Equal(SessionLaunch.ZshFolder, vars["ZDOTDIR"]);
        Assert.False(vars.ContainsKey("PROMPT_COMMAND"));
    }

    [Theory]
    [InlineData("tcsh")]
    [InlineData("csh")]
    public void Tcsh_starts_with_home_at_termillys_startup_file_and_gets_the_users_back(string id)
    {
        var tcsh = new SessionProfile(id, id, $"/bin/{id}", "bash", $"/bin/{id} -l", ProfileSources.Local);
        var (commandLine, vars) = SessionLaunch.WithShellIntegration(tcsh, new Dictionary<string, string> { ["HOME"] = "/Users/me" });
        Assert.Equal($"/bin/{id} -l", commandLine);
        Assert.Equal(SessionLaunch.TcshFolder, vars["HOME"]);
        Assert.Equal("/Users/me", vars["TERMILLY_USER_HOME"]);
        Assert.False(vars.ContainsKey("PROMPT_COMMAND")); // tcsh doesn't read bash's
        Assert.True(File.Exists(Path.Combine(SessionLaunch.TcshFolder, ".tcshrc")));
    }

    [Fact]
    public void Ksh_starts_with_env_at_termillys_script_and_keeps_the_users()
    {
        var ksh = new SessionProfile("ksh", "ksh", "/bin/ksh", "bash", "/bin/ksh -l", ProfileSources.Local);
        var (commandLine, vars) = SessionLaunch.WithShellIntegration(ksh, new Dictionary<string, string> { ["ENV"] = "/Users/me/.kshrc" });
        Assert.Equal("/bin/ksh -l", commandLine);
        Assert.Equal(SessionLaunch.KshScript, vars["ENV"]);
        Assert.Equal("/Users/me/.kshrc", vars["TERMILLY_USER_ENV"]);
        Assert.True(File.Exists(SessionLaunch.KshScript));
    }

    [Theory]
    [InlineData("fish", "fish/vendor_conf.d/termilly.fish")]
    [InlineData("nu", "nushell/vendor/autoload/termilly.nu")]
    public void Fish_and_nu_start_with_termillys_data_folder_first_and_keep_the_users(string id, string file)
    {
        var shell = new SessionProfile(id, id, $"/opt/homebrew/bin/{id}", "bash", $"/opt/homebrew/bin/{id} -l", ProfileSources.Local);
        var (commandLine, vars) = SessionLaunch.WithShellIntegration(shell, new Dictionary<string, string> { ["XDG_DATA_DIRS"] = "/my/share" });
        Assert.Equal($"/opt/homebrew/bin/{id} -l", commandLine);
        Assert.Equal($"{SessionLaunch.XdgFolder}:/my/share", vars["XDG_DATA_DIRS"]);
        Assert.Equal("/my/share", vars["TERMILLY_USER_XDG_DATA_DIRS"]);
        Assert.False(vars.ContainsKey("PROMPT_COMMAND"));
        Assert.True(File.Exists(Path.Combine(SessionLaunch.XdgFolder, file)));
        // Unset: what it means then (the XDG default) follows Termilly's folder, and there's nothing to put back.
        var (_, unset) = SessionLaunch.WithShellIntegration(shell, new Dictionary<string, string> { ["XDG_DATA_DIRS"] = "" });
        Assert.Equal($"{SessionLaunch.XdgFolder}:/usr/local/share:/usr/share", unset["XDG_DATA_DIRS"]);
        Assert.False(unset.ContainsKey("TERMILLY_USER_XDG_DATA_DIRS"));
    }

    [Fact]
    public void Shells_from_package_managers_are_offered_and_beat_the_systems_own()
    {
        var exists = new HashSet<string>
        {
            "/bin/zsh", "/bin/bash", "/bin/tcsh", "/bin/dash", "/opt/homebrew/bin/bash", "/opt/homebrew/bin/fish",
            "/opt/homebrew/bin/zsh", "/usr/local/bin/pwsh", "/Users/me/.cargo/bin/nu", "/opt/homebrew/bin/elvish",
        };
        var profiles = SessionProfiles.PickUnixShells(
            "/bin/zsh",
            ["/bin/bash", "/bin/zsh", "/bin/tcsh", "/bin/dash", "/bin/ksh"],
            ["/opt/homebrew/bin/bash", "/opt/homebrew/bin/zsh", "/opt/homebrew/bin/fish", "/usr/local/bin/pwsh", "/Users/me/.cargo/bin/nu", "/opt/homebrew/bin/elvish"],
            exists.Contains).ToList();
        Assert.Equal(["zsh", "bash", "tcsh", "fish", "pwsh", "nu", "elvish"], profiles.Select(p => p.Id));
        Assert.Equal("/bin/zsh -l", profiles[0].CommandLine); // the login shell stays the one it is
        Assert.Equal("/opt/homebrew/bin/bash -l", profiles[1].CommandLine); // Homebrew's bash 5 over macOS's 3.2
        Assert.Equal("/usr/local/bin/pwsh -Login -NoLogo", profiles[4].CommandLine);
        Assert.Equal(ProfileIcons.Pwsh, profiles[4].Icon); // PowerShell 7's own badge
        Assert.Equal(ProfileIcons.PowerShell, profiles[4].Shell); // and it runs as PowerShell
        Assert.Equal("/opt/homebrew/bin/elvish", profiles[6].CommandLine); // elvish has no -l
    }

    [Fact]
    public void Macs_own_bash_doesnt_say_zsh_is_the_default_at_each_start()
    {
        var bash = new SessionProfile("bash", "bash", "/bin/bash", "bash", "/bin/bash -l", ProfileSources.Local);
        var vars = SessionLaunch.EnvironmentFor(bash, "0.1.0");
        Assert.Equal(OperatingSystem.IsMacOS(), vars.TryGetValue("BASH_SILENCE_DEPRECATION_WARNING", out var quiet) && quiet == "1");
    }

    [Fact]
    public void Without_shells_there_is_sh() =>
        Assert.Equal("sh", Assert.Single(SessionProfiles.PickUnixShells(null, [], [], _ => false)).Id);

    [Fact]
    public void Every_terminal_tells_wsl_it_is_in_termilly()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }
        var powerShell = new SessionProfile("pwsh", "PowerShell", "", "powershell", "pwsh.exe", ProfileSources.Local);
        var vars = SessionLaunch.EnvironmentFor(powerShell, "0.1.0");
        Assert.Equal("1", vars[RemoteIntegration.Variable]);
        Assert.Contains($"{RemoteIntegration.Variable}/u", vars["WSLENV"].Split(':'));
    }

    [Theory]
    [InlineData(null, "LC_TERMILLY/u")]
    [InlineData("", "LC_TERMILLY/u")]
    [InlineData("USERPROFILE/p", "USERPROFILE/p:LC_TERMILLY/u")]
    [InlineData("LC_TERMILLY/u:FOO", "LC_TERMILLY/u:FOO")] // already there: not twice
    [InlineData("lc_termilly", "lc_termilly")] // names compare as Windows' do
    public void Wslenv_gets_each_variable_once(string? inherited, string expected) =>
        Assert.Equal(expected, SessionLaunch.WithWslVariables(inherited, "LC_TERMILLY/u"));

    [Fact]
    public void Cmd_marks_its_prompt_around_the_one_it_shows()
    {
        var cmd = new SessionProfile("cmd", "Command Prompt", "", "cmd", "cmd.exe", ProfileSources.Local);
        var noScript = Path.Combine(_dir, "missing.ps1");
        var (commandLine, vars) = SessionLaunch.WithShellIntegration(cmd, new Dictionary<string, string> { ["PROMPT"] = "$T $P$G" }, noScript);
        Assert.Equal("cmd.exe", commandLine);
        Assert.Equal(@"$e]133;A;shell=cmd$e\$T $P$G$e]133;B$e\", vars["PROMPT"]);
        Assert.Equal(@"$e]133;A;shell=cmd$e\$P$G$e]133;B$e\", SessionLaunch.CmdPrompt(null));
    }

    [Fact]
    public void PowerShell_typed_at_cmds_prompt_loads_the_integration_script()
    {
        var script = Path.Combine(_dir, "it's", "termilly.ps1");
        Directory.CreateDirectory(Path.GetDirectoryName(script)!);
        File.WriteAllText(script, "");
        var cmd = new SessionProfile("cmd", "Command Prompt", "", "cmd", "cmd.exe", ProfileSources.Local);

        var (commandLine, vars) = SessionLaunch.WithShellIntegration(cmd, new Dictionary<string, string>(), script);

        var load = SessionLaunch.PowerShellIntegrationCommand(script);
        Assert.Equal(
            $"cmd.exe /k \"doskey powershell=if [$1]==[] (powershell -NoExit -Command \"{load}\") else powershell $*"
            + $" & doskey pwsh=if [$1]==[] (pwsh -NoExit -Command \"{load}\") else pwsh $*\"", commandLine);
        Assert.Equal("1", vars["TERMILLY_SHELL_INTEGRATION"]);
    }

    [Fact]
    public void Custom_profiles_and_ssh_hosts_are_left_alone()
    {
        var vars = new Dictionary<string, string> { ["A"] = "1" };
        foreach (var profile in new[]
        {
            new SessionProfile("custom-1", "Mine", "", "powershell", "powershell.exe -File x.ps1", ProfileSources.Custom),
            new SessionProfile("ssh-a", "a", "", "ssh", "ssh.exe a", ProfileSources.Ssh),
        })
        {
            var (commandLine, result) = SessionLaunch.WithShellIntegration(profile, vars);
            Assert.Equal(profile.CommandLine, commandLine);
            Assert.Same(vars, result);
        }
    }


    [Theory]
    [InlineData(0, 0)]
    [InlineData(5000, 5000)]
    [InlineData(1000, 1000)]
    [InlineData(42, 0)]
    public void Hidden_scrollback_is_one_of_the_offered_budgets(int stored, int expected) =>
        Assert.Equal(expected, new AppSettings { Session = new() { HiddenScrollback = stored } }.Normalize().Session.HiddenScrollback);

    [Fact]
    public void Triggers_are_cleaned_up_when_settings_load()
    {
        var settings = new AppSettings
        {
            Commands = new()
            {
                Triggers =
                [
                    new TriggerSetting("a", "error", Action: "explode", Scope: "nowhere", Color: "red"),
                    new TriggerSetting("a", "duplicate id"),
                    new TriggerSetting("b", "  "),
                    new TriggerSetting("c", new string('x', 500), Action: "capture", Scope: "tag:prod"),
                ],
            },
        }.Normalize();

        Assert.Equal(["a", "c"], settings.Commands.Triggers!.Select(t => t.Id));
        Assert.Equal(("highlight", "all", (string?)null), (settings.Commands.Triggers![0].Action, settings.Commands.Triggers[0].Scope, settings.Commands.Triggers[0].Color));
        Assert.Equal((300, "capture", "tag:prod"), (settings.Commands.Triggers![1].Pattern.Length, settings.Commands.Triggers[1].Action, settings.Commands.Triggers[1].Scope));
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(4, 4)]
    [InlineData(5, 12)]
    public void Live_agent_limit_is_one_of_the_offered_values(int stored, int expected) =>
        Assert.Equal(expected, new AppSettings { Agents = new() { Limit = stored } }.Normalize().Agents.Limit);
}
