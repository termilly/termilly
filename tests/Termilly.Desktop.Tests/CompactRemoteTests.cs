using System.IO;
using System.Text;
using Termilly.Desktop.Features;
using Termilly.Desktop.Messaging;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>
/// The agent view of an SSH terminal (Features/CompactRemote.cs): Claude Code's transcript on the server, followed over
/// ssh with the terminal's own settings.
/// </summary>
public sealed class CompactRemoteTests
{
    private const string Session = "0b5c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3";
    private static readonly SshServer Server = new("-p 2222 me@box", new Dictionary<string, string> { ["SSH_ASKPASS"] = "pass" });

    private static string User(string uuid, string text) =>
        $$$"""{"type":"user","uuid":"{{{uuid}}}","cwd":"/home/me/app","message":{"role":"user","content":"{{{text}}}"}}""" + "\n";

    private static string Reply(string uuid, string text) =>
        $$$"""{"type":"assistant","uuid":"{{{uuid}}}","cwd":"/home/me/app","message":{"role":"assistant","content":[{"type":"text","text":"{{{text}}}"}]}}""" + "\n";

    /// <summary>ssh as the tests start it: what it was asked, and the output each one gives, written by hand.</summary>
    private sealed class FakeSsh : IProgramStarter
    {
        public List<ProcessRequest> Started { get; } = [];
        public List<FakeProgram> Programs { get; } = [];

        public IRunningProgram Start(ProcessRequest request)
        {
            Started.Add(request);
            var program = new FakeProgram();
            Programs.Add(program);
            return program;
        }
    }

    private sealed class FakeProgram : IRunningProgram
    {
        private readonly List<byte> _output = [];
        public bool Ended { get; set; }
        private volatile bool _disposed;
        public bool Disposed => _disposed;

        public void Write(string text) => _output.AddRange(Encoding.UTF8.GetBytes(text));

        public byte[] TakeOutput()
        {
            var taken = _output.ToArray();
            _output.Clear();
            return taken;
        }

        public void Dispose() => _disposed = true;
    }

    private sealed class NoRepeat : IRepeating
    {
        public void Start(TimeSpan every) { }
        public void Stop() { }
        public void Dispose() { }
    }

    private static CompactFeed Feed(FakeSsh ssh, List<ToPage.CompactLines> sent) =>
        new(sent.Add, (_, _) => new RemoteClaudeSource(Server, ssh, () => new CompactClaude()), _ => new NoRepeat());

    private static string Texts(List<ToPage.CompactLines> sent) =>
        string.Join(" / ", sent.Select(m => string.Join("|", m.Lines.Select(l => l.Text))));

    [Fact]
    public void An_ssh_terminals_claude_session_is_read_from_its_server_over_ssh_with_the_terminals_settings()
    {
        var ssh = new FakeSsh();
        var sent = new List<ToPage.CompactLines>();
        using var feed = Feed(ssh, sent);

        feed.Watch(new FromPage.CompactWatch("pane", Session, "claude"));
        feed.Tick();
        var first = User("u1", "Fix it") + Reply("a1", "Fixed");
        ssh.Programs[0].Write(first[..30]); // a line can come in pieces
        feed.Tick();
        ssh.Programs[0].Write(first[30..]);
        feed.Tick();

        var started = Assert.Single(ssh.Started);
        Assert.Equal(SessionProfiles.SshCommand, started.File);
        Assert.Contains("-p 2222 me@box ", started.CommandLine);
        Assert.DoesNotContain("BatchMode", started.CommandLine); // the profile's password helper needs ssh to ask
        Assert.Contains($"/*/{Session}.jsonl", started.CommandLine);
        Assert.Contains("tail -c +1 -F", started.CommandLine);
        Assert.Equal("pass", started.Environment!["SSH_ASKPASS"]);
        Assert.Equal(" / Fix it|Fixed", Texts(sent));
    }

    [Fact]
    public void A_dropped_connection_is_opened_again_later_from_where_it_stopped()
    {
        var ssh = new FakeSsh();
        var sent = new List<ToPage.CompactLines>();
        using var feed = Feed(ssh, sent);
        var first = User("u1", "Fix it");
        var second = Reply("a1", "Fixed");

        feed.Watch(new FromPage.CompactWatch("pane", Session, "claude"));
        ssh.Programs.Clear();
        feed.Tick();
        ssh.Programs[0].Write(first + second[..10]);
        ssh.Programs[0].Ended = true;
        feed.Tick();
        for (var i = 0; i < 25; i++)
        {
            feed.Tick();
        }
        ssh.Programs[1].Write(second[10..]);
        feed.Tick();

        Assert.Equal(2, ssh.Started.Count);
        Assert.True(ssh.Programs[0].Disposed);
        Assert.Contains($"tail -c +{Encoding.UTF8.GetByteCount(first) + 11} -F", ssh.Started[1].CommandLine);
        Assert.Equal(" / Fix it / Fixed", Texts(sent));
    }

    [Fact]
    public void Switching_the_view_off_ends_the_connection_and_opens_no_other()
    {
        var ssh = new FakeSsh();
        var sent = new List<ToPage.CompactLines>();
        using var feed = Feed(ssh, sent);

        feed.Watch(new FromPage.CompactWatch("pane", Session, "claude"));
        feed.Tick();
        feed.Watch(new FromPage.CompactWatch("pane"));
        for (var i = 0; i < 25; i++)
        {
            feed.Tick();
        }

        var program = Assert.Single(ssh.Programs); // and no other
        Assert.True(SpinWait.SpinUntil(() => program.Disposed, TimeSpan.FromSeconds(5)));
    }

    [Fact]
    public void A_session_id_that_isnt_one_never_reaches_the_servers_shell()
    {
        var ssh = new FakeSsh();
        var source = new RemoteClaudeSource(Server, ssh, () => new CompactClaude());

        Assert.Null(source.Open("x; rm -rf ~"));
        Assert.Null(source.Open("$(id)"));
        Assert.NotNull(source.Open(Session));
        Assert.Empty(ssh.Started); // nothing runs before the first read
    }

    [Fact]
    public void Claude_on_a_server_is_read_there_other_agents_there_not_at_all_and_this_computers_here()
    {
        var local = AgentSessionReaders.ForThisUser(new ClaudeTaskOutput(), new Services.ProcessRunner(), new Services.InstalledAgents());
        var ssh = new FakeSsh();

        Assert.IsType<RemoteClaudeSource>(CompactFeed.SourceOf(local, Server, "claude", ssh));
        Assert.Null(CompactFeed.SourceOf(local, Server, "codex", ssh));
        Assert.Same(local.Of("claude")!.Compact, CompactFeed.SourceOf(local, null, "claude", ssh));
    }

    [Fact]
    public void An_ssh_profiles_server_is_its_ssh_arguments_and_a_local_shell_has_none()
    {
        var env = new Dictionary<string, string> { ["SSH_ASKPASS"] = "x" };
        var ssh = new SessionProfile("s", "box", "", "ssh", $"{SessionProfiles.SshCommand} -p 2222 me@box", ProfileSources.Ssh, Environment: env);
        var bash = new SessionProfile("b", "bash", "", "bash", "bash", "shell");

        Assert.Equal(new SshServer("-p 2222 me@box", env), SshServer.Of(ssh));
        Assert.Null(SshServer.Of(bash));
        Assert.Null(SshServer.Of(null));
    }

    /// <summary>ssh running find on the server: what it was asked, and what the server lists.</summary>
    private sealed class FakeFind(string listed, Exception? fails = null) : IProcessRunner
    {
        public List<ProcessRequest> Asked { get; } = [];

        public ProcessResult Run(ProcessRequest request) => throw new NotSupportedException();

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default)
        {
            Asked.Add(request);
            return fails is null ? Task.FromResult(new ProcessResult(0, Encoding.UTF8.GetBytes(listed), "", false)) : Task.FromException<ProcessResult>(fails);
        }
    }

    [Fact]
    public async Task The_at_picker_of_an_ssh_terminal_offers_the_servers_files_best_first()
    {
        var find = new FakeFind("./src/app/notes.txt\0./README.md\0./src/App.cs\0./web/my\napp.js\0./cut sh");

        var found = await CompactFiles.FindOnServerAsync(find, Server, "/home/me/my app", "app");

        Assert.Equal(["src/App.cs", "web/my\napp.js", "src/app/notes.txt"], found); // a name cut short by the limit is left out
        var asked = Assert.Single(find.Asked);
        Assert.Contains("-p 2222 me@box ", asked.CommandLine);
        Assert.Contains("cd '\\''/home/me/my app'\\''", asked.CommandLine); // quoted for sh inside sh -c's own quotes
        Assert.Contains("node_modules", asked.CommandLine);
        Assert.Contains("-prune", asked.CommandLine);
    }

    [Fact]
    public async Task A_server_that_cant_be_reached_in_time_offers_nothing()
    {
        var find = new FakeFind("", new ProcessTimeoutException("ssh"));

        Assert.Empty(await CompactFiles.FindOnServerAsync(find, Server, "/home/me", "x"));
    }

    [Fact]
    public void A_profile_without_a_password_helper_never_waits_for_a_password()
    {
        var request = new SshServer("me@box", null).Running("true");

        Assert.Contains("-o BatchMode=yes", request.CommandLine);
    }

    /// <summary>sh on this computer, standing in for the server's (on Windows only where Git's is on PATH).</summary>
    private static string? Sh() =>
        (System.Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator)
            .Select(dir => Path.Combine(dir, OperatingSystem.IsWindows() ? "sh.exe" : "sh")).FirstOrDefault(File.Exists);

    /// <summary>What ssh hands the server's shell: the command as one word, run there as sh would.</summary>
    private static ProcessRequest OnSh(string sh, string command, Dictionary<string, string>? env = null) =>
        new(sh, ["-c", command]) { Environment = env, Timeout = TimeSpan.FromSeconds(20) };

    [Fact]
    public void The_follow_command_waits_for_the_transcript_reads_it_from_a_byte_and_ends_when_the_connection_does()
    {
        if (Sh() is not { } sh)
        {
            return;
        }
        var config = Path.Combine(Path.GetTempPath(), "termilly-remote-" + Guid.NewGuid().ToString("N"));
        try
        {
            var folder = Directory.CreateDirectory(Path.Combine(config, "projects", "-home-me-app")).FullName;
            var env = new Dictionary<string, string> { ["CLAUDE_CONFIG_DIR"] = config.Replace('\\', '/') };
            using (var program = new ProgramStarter().Start(OnSh(sh, RemoteClaudeSource.FollowCommand(Session, 3), env)))
            {
                Thread.Sleep(500);
                File.WriteAllText(Path.Combine(folder, Session + ".jsonl"), "abcdef\n"); // written after the follow began
                var output = "";
                for (var waited = 0; waited < 100 && !output.Contains('\n'); waited++)
                {
                    Thread.Sleep(100);
                    output += Encoding.UTF8.GetString(program.TakeOutput());
                }
                Assert.Equal("def\n", output);
            }
            // The connection's input ends at once: the follow ends with it, rather than running on.
            var ended = TestServices.Runner.Run(OnSh(sh, RemoteClaudeSource.FollowCommand(Session, 0), env) with { Input = "" });
            Assert.True(ended.ExitCode >= 0);
        }
        finally
        {
            Directory.Delete(config, recursive: true);
        }
    }

    [Fact]
    public void The_find_command_lists_every_file_by_its_whole_name_and_skips_the_folders_never_meant()
    {
        if (Sh() is not { } sh)
        {
            return;
        }
        var dir = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "termilly-find-" + Guid.NewGuid().ToString("N") + " x")).FullName;
        try
        {
            Directory.CreateDirectory(Path.Combine(dir, "src"));
            Directory.CreateDirectory(Path.Combine(dir, "node_modules", "lib"));
            File.WriteAllText(Path.Combine(dir, "src", "it's here.cs"), "");
            File.WriteAllText(Path.Combine(dir, "node_modules", "lib", "here.js"), "");

            var listed = TestServices.Runner.Run(OnSh(sh, CompactFiles.FindCommand(dir.Replace('\\', '/')))).Text;

            Assert.Equal(["./src/it's here.cs"], listed.Split('\0')[..^1]);
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }
}
