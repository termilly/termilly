using System.IO;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Termilly.Desktop;

/// <summary>Where GitHub Copilot keeps its sessions: COPILOT_HOME, else ~/.copilot; a folder per session, its events in it.</summary>
internal static partial class CopilotFiles
{
    public const string HomeVariable = "COPILOT_HOME";
    public const string Folder = ".copilot";
    public const string Sessions = "session-state";
    public const string Events = "events.jsonl";
    /// <summary>How many of the newest sessions are looked in for the models the account may use.</summary>
    private const int NewestSessions = 5;

    private const string ModelsField = "availableModels";
    private const string Data = "data";

    /// <summary>The file of model providers the user added in Copilot's /model, in its home.</summary>
    public const string ProvidersFile = "providers.json";

    /// <summary>Variables that send Copilot's prompts to a provider of the user's own (BYOK), or to none (offline).</summary>
    private static readonly string[] OwnProviderVariables = ["COPILOT_PROVIDER_BASE_URL", "COPILOT_PROVIDERS_CONFIG", "COPILOT_OFFLINE"];

    public static string Home() => Home(Environment.GetEnvironmentVariable);

    private static string Home(Func<string, string?> variable) =>
        variable(HomeVariable) is { } set && !string.IsNullOrWhiteSpace(set)
            ? set
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), Folder);

    /// <summary>
    /// Whether Copilot's prompts go to GitHub's plan: not when a provider of the user's own is set (a variable, or one
    /// added in /model), whose prompts can each be billed.
    /// </summary>
    public static bool OnGitHubPlan(Func<string, string?> variable, Func<string, bool> exists) =>
        !OwnProviderVariables.Any(name => !string.IsNullOrWhiteSpace(variable(name)))
        && !exists(Path.Combine(Home(variable), ProvidersFile));

    public static string SessionsDirectory() => Path.Combine(Home(), Sessions);

    /// <summary>A session's events, or null while there are none; an id that isn't one names nothing.</summary>
    public static string? FindEvents(string sessions, string session) =>
        SessionId().IsMatch(session) && Path.Combine(sessions, session, Events) is var path && File.Exists(path) ? path : null;

    /// <summary>Copilot's session files under a sessions folder.</summary>
    public static UsageSource Source(string sessions) =>
        new(session => FindEvents(sessions, session), (path, session) => new CopilotSessionUsage(path, session));

    /// <summary>
    /// The models the account may use, as the newest session that says so said (Copilot writes them as it picks one
    /// itself); none when no session has.
    /// </summary>
    public static IReadOnlyList<string> AvailableModels(string sessions)
    {
        if (!Directory.Exists(sessions))
        {
            return [];
        }
        var newest = new DirectoryInfo(sessions).EnumerateDirectories().OrderByDescending(d => d.LastWriteTimeUtc).Take(NewestSessions);
        foreach (var folder in newest)
        {
            if (LastModels(Path.Combine(folder.FullName, Events)) is { Count: > 0 } models)
            {
                return models;
            }
        }
        return [];
    }

    private static List<string>? LastModels(string path)
    {
        List<string>? last = null;
        try
        {
            foreach (var line in File.ReadLines(path))
            {
                if (line.Contains(ModelsField, StringComparison.Ordinal) && Models(line) is { } models)
                {
                    last = models;
                }
            }
        }
        catch (IOException)
        {
            return last; // gone or written to meanwhile: what was read so far
        }
        return last;
    }

    private static List<string>? Models(string line)
    {
        try
        {
            using var doc = JsonDocument.Parse(line);
            return doc.RootElement.TryGetProperty(Data, out var data) && data.ValueKind == JsonValueKind.Object
                && data.TryGetProperty(ModelsField, out var list) && list.ValueKind == JsonValueKind.Array
                ? [.. list.EnumerateArray().Where(m => m.ValueKind == JsonValueKind.String).Select(m => m.GetString()!)]
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    [GeneratedRegex("^[A-Za-z0-9-]{1,64}$")]
    private static partial Regex SessionId();
}

/// <summary>
/// Reads the token use out of one Copilot session's events, a little at a time: from each request's usage record the
/// model, the totals and how full its context is; from its start, its version and folder. Everything else is skipped
/// without being decoded.
/// </summary>
internal sealed class CopilotSessionUsage(string path, string session) : IUsageReader
{
    /// <summary>A line this long is a tool's output or a file, never a usage record: skipped unread.</summary>
    private const int MaxLine = 4 << 20;
    private const string SessionStart = "session.start";
    private const string UsageRecord = "session.usage_record";

    private static readonly byte[] StartMark = "\"session.start\""u8.ToArray();
    private static readonly byte[] RecordMark = "\"session.usage_record\""u8.ToArray();

    private readonly TranscriptTail _tail = new(path, MaxLine);
    private string? _model;
    private long _window;
    private long _context;
    private long _input;
    private long _cacheRead;
    private long _cacheWrite;
    private long _output;
    private int _requests;
    private string? _version;
    private string? _cwd;
    private DateTimeOffset? _started;
    private DateTimeOffset? _last;

    public ClaudeUsage Usage => new(session, _model, Math.Max(_window, _context), _context, _input, _cacheWrite, _cacheRead, _output,
        _requests, 0, _version, GitBranch.Of(_cwd), _started, _last);

    public bool Read() => _tail.Read(Line);

    private bool Line(ReadOnlySpan<byte> line)
    {
        if (line.IndexOf(RecordMark) < 0 && line.IndexOf(StartMark) < 0)
        {
            return false;
        }
        return EventLine.Read(line, Fields.Data, (type, data, at) => type switch
        {
            SessionStart => Start(data),
            UsageRecord => data.TryGetProperty(Fields.Usage, out var usage) && usage.ValueKind == JsonValueKind.Object && Record(usage, at),
            _ => false,
        });
    }

    private bool Start(JsonElement data)
    {
        _started = Json.Str(data, Fields.StartTime) is { } start && DateTimeOffset.TryParse(start, out var when) ? when : _started;
        _version = Json.Str(data, Fields.Version) ?? _version;
        _cwd = data.TryGetProperty(Fields.Context, out var context) && context.ValueKind == JsonValueKind.Object ? Json.Str(context, Fields.Cwd) ?? _cwd : _cwd;
        return true;
    }

    /// <summary>One request: its input counts what came from the cache too, which is kept apart, as Claude Code's is.</summary>
    private bool Record(JsonElement usage, DateTimeOffset? at)
    {
        var input = Json.Num(usage, Fields.InputTokens);
        var cacheRead = Json.Num(usage, Fields.CacheReadTokens);
        var output = Json.Num(usage, Fields.OutputTokens);
        _model = Json.Str(usage, Fields.Model) ?? _model;
        _input += Math.Max(0, input - cacheRead);
        _cacheRead += cacheRead;
        _cacheWrite += Json.Num(usage, Fields.CacheWriteTokens);
        _output += output;
        _context = input + output;
        _window = Json.Num(usage, Fields.MaxPromptTokens) is > 0 and var window ? window : _window;
        _requests++;
        _last = at ?? _last;
        return true;
    }

    private static class Fields
    {
        public const string Data = "data";
        public const string Usage = "usage";
        public const string StartTime = "startTime";
        public const string Version = "copilotVersion";
        public const string Context = "context";
        public const string Cwd = "cwd";
        public const string Model = "model";
        public const string InputTokens = "inputTokens";
        public const string OutputTokens = "outputTokens";
        public const string CacheReadTokens = "cacheReadTokens";
        public const string CacheWriteTokens = "cacheWriteTokens";
        public const string MaxPromptTokens = "maxPromptTokens";
    }
}

/// <summary>How GitHub Copilot is signed in, as far as what its prompts cost.</summary>
internal interface ICopilotAccount
{
    /// <summary>Whether its prompts go to GitHub's plan, not to a provider of the user's own.</summary>
    bool OnGitHubPlan();
}

/// <summary>Copilot's sign-in, read from this process's variables and Copilot's home.</summary>
internal sealed class CopilotAccount : ICopilotAccount
{
    public bool OnGitHubPlan() => CopilotFiles.OnGitHubPlan(Environment.GetEnvironmentVariable, File.Exists);
}
