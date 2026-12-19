using System.IO;

namespace Termilly.Desktop.Tests;

/// <summary>GitHub Copilot's session events (~/.copilot/session-state/&lt;session&gt;/events.jsonl), as Copilot 1.0.125 writes them.</summary>
public sealed class CopilotUsageTests : IDisposable
{
    private const string Session = "fc1f8a6e-b5b0-48b9-b022-469e55e90630";
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-copilot-" + Guid.NewGuid().ToString("N"));

    public CopilotUsageTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private const string Start = """{"type":"session.start","data":{"sessionId":"fc1f8a6e-b5b0-48b9-b022-469e55e90630","copilotVersion":"1.0.125","startTime":"2026-12-14T09:46:33.397Z","context":{"cwd":"C:\\nowhere"}},"timestamp":"2026-12-14T09:46:33.400Z"}""";
    private const string Message = """{"type":"assistant.message","data":{"content":"session.usage_record is a word here"},"timestamp":"2026-12-14T09:46:40.000Z"}""";
    private const string Models = """{"type":"session.auto_mode_resolved","data":{"chosenModel":"mai-code-2-flash","availableModels":["mai-code-2-flash","gpt-5.5"]},"timestamp":"2026-12-14T09:46:34.000Z"}""";

    private static string Record(long input, long cacheRead, long output, long window) =>
        "{\"type\":\"session.usage_record\",\"data\":{\"usage\":{\"model\":\"mai-code-2-flash\",\"modelDisplayName\":\"MAI Code 2 Flash\","
        + $"\"inputTokens\":{input},\"outputTokens\":{output},\"cacheReadTokens\":{cacheRead},\"cacheWriteTokens\":0,"
        + $"\"maxPromptTokens\":{window},\"reasoningEffort\":\"medium\"}}}},\"timestamp\":\"2026-12-14T09:46:41.000Z\"}}";

    private string Events(params string[] lines)
    {
        var folder = Directory.CreateDirectory(Path.Combine(_dir, Session)).FullName;
        var path = Path.Combine(folder, "events.jsonl");
        File.WriteAllText(path, string.Join("\n", lines) + "\n");
        return path;
    }

    [Fact]
    public void A_session_gives_the_model_tokens_context_and_version()
    {
        var reader = new CopilotSessionUsage(Events(Start, Message, Record(25604, 6656, 6, 922_000)), Session);
        Assert.True(reader.Read());
        var u = reader.Usage;
        Assert.Equal(("mai-code-2-flash", 922_000L, 25_610L, "1.0.125"), (u.Model, u.ContextWindow, u.Context, u.Version));
        Assert.Equal((25604L - 6656L, 6656L, 6L, 1), (u.Input, u.CacheRead, u.Output, u.Replies));
        Assert.Equal(DateTimeOffset.Parse("2026-12-14T09:46:33.397Z", System.Globalization.CultureInfo.InvariantCulture), u.Started);
    }

    [Fact]
    public void Only_what_was_added_is_read_and_each_request_adds_up()
    {
        var path = Events(Start, Record(100, 0, 10, 1000));
        var reader = new CopilotSessionUsage(path, Session);
        Assert.True(reader.Read());
        Assert.False(reader.Read());
        File.AppendAllText(path, Record(300, 100, 30, 1000) + "\n");
        Assert.True(reader.Read());
        Assert.Equal((300L, 100L, 40L, 330L, 2), (reader.Usage.Input, reader.Usage.CacheRead, reader.Usage.Output, reader.Usage.Context, reader.Usage.Replies));
    }

    [Fact]
    public void A_session_is_found_by_its_id_only()
    {
        var path = Events(Start);
        Assert.Equal(path, CopilotFiles.FindEvents(_dir, Session));
        Assert.Null(CopilotFiles.FindEvents(_dir, "7d1e2f30-0000-0000-0000-000000000000"));
        Assert.Null(CopilotFiles.FindEvents(_dir, @"..\elsewhere"));
    }

    [Fact]
    public void The_models_its_account_may_use_are_the_newest_session_says()
    {
        Events(Start, Models);
        Assert.Equal(["mai-code-2-flash", "gpt-5.5"], CopilotFiles.AvailableModels(_dir));
        Assert.Empty(CopilotFiles.AvailableModels(Path.Combine(_dir, "none")));
    }
}
