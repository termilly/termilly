using System.IO;
using System.Text.Json;
using System.Text.RegularExpressions;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// Where OpenCode keeps its sessions: one database (XDG_DATA_HOME, else ~/.local/share, on every system), which it
/// writes as it works. A session is read through OpenCode itself (`opencode session export`), not from the database.
/// </summary>
internal static partial class OpenCodeFiles
{
    public const string DataVariable = "XDG_DATA_HOME";
    private const string DefaultData = ".local/share";
    private const string Folder = "opencode";
    private const string DatabaseFile = "opencode.db";

    public static string DatabasePath()
    {
        var data = Environment.GetEnvironmentVariable(DataVariable) is { } set && !string.IsNullOrWhiteSpace(set)
            ? set
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), DefaultData);
        return Path.Combine(data, Folder, DatabaseFile);
    }

    /// <summary>OpenCode's sessions, read with its program at <paramref name="program"/> (none when it isn't installed).</summary>
    public static UsageSource Source(string database, IProcessRunner runner, Func<string?> program) =>
        new(session => SessionId().IsMatch(session) && File.Exists(database) ? database : null,
            (path, session) => new OpenCodeSessionUsage(path, session, runner, program() ?? AgentKinds.OpenCode));

    [GeneratedRegex("^ses_[A-Za-z0-9]{1,64}$")]
    private static partial Regex SessionId();
}

/// <summary>
/// One OpenCode session's token use, from its export: asked again only once OpenCode wrote to its database since, and
/// not more often than every <paramref name="minGap"/> (it writes all through a turn).
/// </summary>
internal sealed class OpenCodeSessionUsage(string database, string session, IProcessRunner runner, string program, TimeSpan? minGap = null)
    : IUsageReader
{
    private static readonly TimeSpan DefaultGap = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan ExportTimeout = TimeSpan.FromSeconds(15);
    /// <summary>What OpenCode writes beside its database while it works.</summary>
    private const string WriteAheadLog = "-wal";

    private readonly TimeSpan _gap = minGap ?? DefaultGap;
    private DateTime _written = DateTime.MinValue;
    private DateTime _asked = DateTime.MinValue;
    private ClaudeUsage _usage = new(session, null, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null);

    public ClaudeUsage Usage => _usage;

    public bool Read()
    {
        var written = LastWritten();
        if (written <= _written || DateTime.UtcNow - _asked < _gap)
        {
            return false;
        }
        _asked = DateTime.UtcNow;
        var result = runner.Run(new ProcessRequest(program, ["session", "export", session]) { Timeout = ExportTimeout, WorkingDirectory = Path.GetTempPath() });
        if (!result.Succeeded || Parse(result.Text) is not { } usage)
        {
            return false;
        }
        _written = written;
        var changed = usage != _usage;
        _usage = usage;
        return changed;
    }

    private DateTime LastWritten()
    {
        var log = database + WriteAheadLog;
        var main = File.Exists(database) ? File.GetLastWriteTimeUtc(database) : DateTime.MinValue;
        return File.Exists(log) && File.GetLastWriteTimeUtc(log) is var logged && logged > main ? logged : main;
    }

    /// <summary>The export's session: its model and totals. Its input counts what came from the cache, which is kept apart.</summary>
    private ClaudeUsage? Parse(string text)
    {
        try
        {
            using var doc = JsonDocument.Parse(text);
            if (!doc.RootElement.TryGetProperty(Fields.Info, out var info) || info.ValueKind != JsonValueKind.Object)
            {
                return null;
            }
            var model = info.TryGetProperty(Fields.Model, out var m) && m.ValueKind == JsonValueKind.Object ? Json.Str(m, Fields.Id) : null;
            var tokens = info.TryGetProperty(Fields.Tokens, out var t) && t.ValueKind == JsonValueKind.Object ? t : default;
            var cache = tokens.ValueKind == JsonValueKind.Object && tokens.TryGetProperty(Fields.Cache, out var c) && c.ValueKind == JsonValueKind.Object ? c : default;
            long Of(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object ? Json.Num(e, name) : 0;
            var cacheRead = Of(cache, Fields.Read);
            var time = info.TryGetProperty(Fields.Time, out var tm) && tm.ValueKind == JsonValueKind.Object ? tm : default;
            DateTimeOffset? At(string name) => Of(time, name) is > 0 and var ms ? DateTimeOffset.FromUnixTimeMilliseconds(ms) : null;
            return new ClaudeUsage(session, model, 0, 0, Math.Max(0, Of(tokens, Fields.Input) - cacheRead), Of(cache, Fields.Write), cacheRead,
                Of(tokens, Fields.Output) + Of(tokens, Fields.Reasoning), 0, 0, Json.Str(info, Fields.Version),
                GitBranch.Of(Json.Str(info, Fields.Directory)), At(Fields.Created), At(Fields.Updated));
        }
        catch (JsonException)
        {
            return null; // not an export: OpenCode said something else
        }
    }

    private static class Fields
    {
        public const string Info = "info";
        public const string Model = "model";
        public const string Id = "id";
        public const string Tokens = "tokens";
        public const string Input = "input";
        public const string Output = "output";
        public const string Reasoning = "reasoning";
        public const string Cache = "cache";
        public const string Read = "read";
        public const string Write = "write";
        public const string Version = "version";
        public const string Directory = "directory";
        public const string Time = "time";
        public const string Created = "created";
        public const string Updated = "updated";
    }
}
