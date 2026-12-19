using System.IO;
using System.Text;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Tests;

/// <summary>OpenCode's session as `opencode session export` gives it (OpenCode 2.4.6): read only after its database changed.</summary>
public sealed class OpenCodeUsageTests : IDisposable
{
    private const string Session = "ses_d8c0d8dcaffe5n5DE0Rfnag9mI";
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-opencode-" + Guid.NewGuid().ToString("N"));

    public OpenCodeUsageTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static string Export(long input, long output, long cacheRead) =>
        "{\"info\":{\"id\":\"" + Session + "\",\"version\":\"2.4.6\",\"directory\":\"C:\\\\nowhere\",\"model\":{\"id\":\"big-pickle\",\"providerID\":\"opencode\",\"variant\":\"default\"},"
        + $"\"tokens\":{{\"input\":{input},\"output\":{output},\"reasoning\":421,\"cache\":{{\"read\":{cacheRead},\"write\":0}}}},"
        + "\"time\":{\"created\":1797241605000,\"updated\":1797241620000}},\"messages\":[]}";

    private sealed class Exporter(string answer) : IProcessRunner
    {
        public List<ProcessRequest> Asked { get; } = [];
        public string Answer { get; set; } = answer;

        public ProcessResult Run(ProcessRequest request)
        {
            Asked.Add(request);
            return new ProcessResult(0, Encoding.UTF8.GetBytes(Answer), "", false);
        }

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancel = default) => Task.FromResult(Run(request));
    }

    private string Database()
    {
        var path = Path.Combine(_dir, "opencode.db");
        File.WriteAllText(path, "");
        return path;
    }

    [Fact]
    public void A_session_gives_its_model_and_tokens_from_its_export()
    {
        var runner = new Exporter(Export(11088, 40, 9728));
        var reader = new OpenCodeSessionUsage(Database(), Session, runner, "opencode");
        Assert.True(reader.Read());
        var u = reader.Usage;
        Assert.Equal(("big-pickle", 11088L - 9728L, 9728L, 40L + 421L), (u.Model, u.Input, u.CacheRead, u.Output));
        Assert.Equal(["session", "export", Session], Assert.Single(runner.Asked).Arguments);
    }

    [Fact]
    public void It_is_asked_again_only_once_its_database_changed()
    {
        var database = Database();
        var runner = new Exporter(Export(100, 10, 0));
        var reader = new OpenCodeSessionUsage(database, Session, runner, "opencode", TimeSpan.Zero);
        Assert.True(reader.Read());
        Assert.False(reader.Read());
        Assert.Single(runner.Asked);
        runner.Answer = Export(300, 30, 100);
        File.SetLastWriteTimeUtc(database, DateTime.UtcNow.AddMinutes(1));
        Assert.True(reader.Read());
        Assert.Equal((200L, 100L, 30L + 421L), (reader.Usage.Input, reader.Usage.CacheRead, reader.Usage.Output));
    }

    [Fact]
    public void An_export_that_fails_or_isnt_json_changes_nothing()
    {
        var reader = new OpenCodeSessionUsage(Database(), Session, new Exporter("Error: session not found"), "opencode");
        Assert.False(reader.Read());
        Assert.Null(reader.Usage.Model);
    }

    /// <summary>OpenCode's ids have an underscore (ses_…): the tracker follows them as it does Claude Code's and Codex's.</summary>
    [Fact]
    public void The_tracker_follows_an_opencode_session()
    {
        var reports = new List<ClaudeUsage>();
        var runner = new Exporter(Export(11088, 40, 9728));
        using var tracker = new UsageTracker((_, usage) => { lock (reports) { reports.Add(usage); } },
            OpenCodeFiles.Source(Database(), runner, () => "opencode"));
        tracker.Track("pane-1", Session);
        tracker.Tick();
        bool Reported()
        {
            lock (reports)
            {
                return reports.Any(r => r.Session == Session && r.Model == "big-pickle");
            }
        }
        Assert.True(SpinWait.SpinUntil(Reported, TimeSpan.FromSeconds(5)));
    }
}
