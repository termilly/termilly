using System.IO;
using System.Text.Json;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// A model Claude Code offers this account: <see cref="Value"/> is what --model and /model take (an alias such as opus,
/// or a full id), <see cref="Model"/> the model it runs now, <see cref="Older"/> one of those under "older models",
/// and <see cref="Efforts"/> the effort levels it takes, least first (none: it takes no effort).
/// </summary>
internal sealed record ClaudeModel(string Value, string Model, string Name, string? Description, bool Older, IReadOnlyList<string> Efforts);

/// <summary>Asks Claude Code which models this account may use, as its own /model lists them.</summary>
internal interface IClaudeModelSource
{
    /// <summary>The models, or null when Claude Code couldn't say (not signed in, too slow, an older version).</summary>
    Task<IReadOnlyList<ClaudeModel>?> AskAsync(string claude);
}

/// <summary>
/// Starts Claude Code as the Agent SDK does and reads the models its first answer lists. Nothing is asked of a model,
/// so it costs nothing; safe mode keeps the user's hooks, plugins and MCP servers out of it, and the session isn't saved.
/// </summary>
internal sealed class ClaudeModelSource(IProcessRunner runner) : IClaudeModelSource
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly string[] Arguments =
        ["-p", "--safe-mode", "--no-session-persistence", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"];
    /// <summary>The SDK's first message: Claude Code answers it with its commands, its models and the account.</summary>
    private const string Initialize = """{"type":"control_request","request_id":"termilly-models","request":{"subtype":"initialize"}}""" + "\n";
    private static readonly byte[] Answered = "\"control_response\""u8.ToArray();

    public async Task<IReadOnlyList<ClaudeModel>?> AskAsync(string claude)
    {
        try
        {
            var result = await runner.RunAsync(new ProcessRequest(claude, Arguments)
            {
                Input = Initialize, Timeout = Timeout, DoneWhen = output => output.AsSpan().IndexOf(Answered) >= 0 && output[^1] == (byte)'\n',
            }).ConfigureAwait(false);
            return ClaudeModelAnswer.Parse(result.Text);
        }
        catch (IOException)
        {
            return null;
        }
    }
}

/// <summary>Claude Code's answer to the SDK's first message, read for its models.</summary>
internal static class ClaudeModelAnswer
{
    private const string ControlResponse = "control_response";

    private sealed record Line(string? Type, Envelope? Response);

    private sealed record Envelope(Answer? Response);

    private sealed record Answer(IReadOnlyList<Offered>? Models);

    private sealed record Offered(
        string? Value, string? ResolvedModel, string? DisplayName, string? Description, bool Overflow, bool SupportsEffort,
        IReadOnlyList<string>? SupportedEffortLevels);

    /// <summary>The models in Claude Code's output; null when it has no answer with any.</summary>
    public static IReadOnlyList<ClaudeModel>? Parse(string output)
    {
        foreach (var text in output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!text.Contains(ControlResponse, StringComparison.Ordinal))
            {
                continue;
            }
            try
            {
                var line = JsonSerializer.Deserialize<Line>(text, PageChannel.Json);
                if (line is { Type: ControlResponse, Response.Response.Models: { Count: > 0 } offered })
                {
                    return [.. offered.Where(m => !string.IsNullOrWhiteSpace(m.Value)).Select(Model)];
                }
            }
            catch (JsonException)
            {
                // Another answer, in a shape this doesn't read: the next line may be the one.
            }
        }
        return null;
    }

    private static ClaudeModel Model(Offered m) => new(
        m.Value!, m.ResolvedModel ?? m.Value!, m.DisplayName ?? m.Value!, m.Description, m.Overflow,
        m.SupportsEffort ? m.SupportedEffortLevels ?? [] : []);
}

/// <summary>The last models Claude Code listed, kept in a file so the pickers have them before it's asked again.</summary>
internal sealed class ClaudeModelCache(string path)
{
    public const string FileName = "claude-models.json";

    private sealed record Saved(IReadOnlyList<ClaudeModel> Models);

    public IReadOnlyList<ClaudeModel> Read()
    {
        try
        {
            return JsonSerializer.Deserialize<Saved>(File.ReadAllText(path), PageChannel.Json)?.Models ?? [];
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException)
        {
            return [];
        }
    }

    public void Save(IReadOnlyList<ClaudeModel> models)
    {
        try
        {
            AppPaths.WriteAtomically(path, JsonSerializer.Serialize(new Saved(models), PageChannel.Json));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Not kept: they're asked for again next start.
        }
    }
}
