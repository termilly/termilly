using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// A Claude Code session's token use so far, from its transcript. <see cref="Context"/> is what the last reply took
/// in and wrote (how full the context is), out of <see cref="ContextWindow"/>; the totals add up every reply.
/// </summary>
internal sealed record ClaudeUsage(
    string Session, string? Model, long ContextWindow, long Context,
    long Input, long CacheWrite, long CacheRead, long Output, int Replies, int Compactions,
    string? Version, string? Branch, DateTimeOffset? Started, DateTimeOffset? Last)
{
    /// <summary>What these tokens would cost on the API (Pricing.cs); null for a model not in its table.</summary>
    public double? EstimatedUsd => Pricing.Estimate(Model, Input, CacheWrite, CacheRead, Output);
}

/// <summary>
/// Reads the token use out of one Claude Code transcript (~/.claude/projects/&lt;folder&gt;/&lt;session&gt;.jsonl),
/// a little at a time: each <see cref="Read"/> takes only what was written since the last. Only the usage, model and
/// a few session details are kept; prompts, replies and tool output are skipped without being decoded.
/// </summary>
internal sealed class TranscriptUsage : IUsageReader
{
    /// <summary>A line this long is a tool result or a file, never a reply's usage: skipped unread.</summary>
    private const int MaxLine = 4 << 20;

    private const string Assistant = "assistant";
    private const string CompactBoundary = "compact_boundary";
    /// <summary>In the requested model's name, the 1M-token context ("claude-opus-5-5[1m]").</summary>
    private const string LongContextMark = "[1m]";
    private const long DefaultContextWindow = 200_000;
    private const long MidContextWindow = 400_000;
    private const long LongContextWindow = 1_000_000;
    /// <summary>The windows Claude's models come in, smallest first: what a context past the guessed one is measured against.</summary>
    private static readonly long[] ContextWindows = [DefaultContextWindow, MidContextWindow, LongContextWindow];

    private static readonly byte[] AssistantMark = "\"type\":\"assistant\""u8.ToArray();
    private static readonly byte[] CompactMark = "\"compact_boundary\""u8.ToArray();

    private readonly string _session;
    // One reply is written as several lines (one per content block), each with the reply's usage: the last one counts.
    private readonly Dictionary<string, Tokens> _replies = new();
    private readonly TranscriptTail _tail;
    private string? _model;
    private long _window = DefaultContextWindow;
    private long _context;
    private Tokens _total;
    private int _compactions;
    private string? _version;
    /// <summary>The folder Claude works in (its latest); the branch is read from the repo there, if it is one.</summary>
    private string? _cwd;
    private DateTimeOffset? _started;
    private DateTimeOffset? _last;

    /// <param name="sidechain">A subagent's own transcript, whose replies are all sidechain lines (which a session's
    /// transcript skips: they're its subagents').</param>
    public TranscriptUsage(string path, string session, bool sidechain = false)
    {
        _tail = new TranscriptTail(path, MaxLine);
        _session = session;
        _sidechain = sidechain;
    }

    private readonly bool _sidechain;

    public string Path => _tail.Path;

    public ClaudeUsage Usage => new(_session, _model, _window, _context, _total.In, _total.Write, _total.Read, _total.Out,
        _replies.Count, _compactions, _version, GitBranch.Of(_cwd), _started, _last);

    /// <summary>Reads what was added since the last call; true when the usage changed.</summary>
    public bool Read() => _tail.Read(Line);

    private bool Line(ReadOnlySpan<byte> line)
    {
        var assistant = line.IndexOf(AssistantMark) >= 0;
        if (!assistant && line.IndexOf(CompactMark) < 0 && _started is not null)
        {
            return false;
        }
        try
        {
            using var doc = JsonDocument.Parse(line.ToArray());
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return false;
            }
            if (Str(root, Fields.Timestamp) is { } stamp && DateTimeOffset.TryParse(stamp, out var at))
            {
                _started ??= at;
            }
            if (Str(root, Fields.Subtype) == CompactBoundary)
            {
                _compactions++;
                _context = 0;
                return true;
            }
            if (ReplyUsage(root) is not ({ } message, { } usage))
            {
                return false;
            }
            AddReply(root, message, usage);
            return true;
        }
        catch (JsonException)
        {
            return false; // a line still being written, or not JSON
        }
    }

    /// <summary>A reply's message and its usage; null for any other line (a subagent's, in a session's transcript).</summary>
    private (JsonElement Message, JsonElement Usage)? ReplyUsage(JsonElement root) =>
        Str(root, Fields.Type) == Assistant
        && (_sidechain || !root.TryGetProperty(Fields.IsSidechain, out var side) || side.ValueKind != JsonValueKind.True)
        && root.TryGetProperty(Fields.Message, out var message) && message.ValueKind == JsonValueKind.Object
        && message.TryGetProperty(Fields.Usage, out var usage) && usage.ValueKind == JsonValueKind.Object
            ? (message, usage)
            : null;

    private void AddReply(JsonElement root, JsonElement message, JsonElement usage)
    {
        var reply = new Tokens(Num(usage, Fields.InputTokens), Num(usage, Fields.CacheWriteTokens), Num(usage, Fields.CacheReadTokens), Num(usage, Fields.OutputTokens));
        var id = Str(message, Fields.Id) ?? Str(root, Fields.Uuid) ?? Guid.NewGuid().ToString();
        if (_replies.TryGetValue(id, out var before))
        {
            _total -= before;
        }
        _replies[id] = reply;
        _total += reply;
        // What the reply took in: Claude Code's own context figure counts input and cache, not the reply's output.
        _context = reply.In + reply.Write + reply.Read;
        if (Str(message, Fields.Model) is { } model && !model.StartsWith('<'))
        {
            _model = model;
        }
        // The model as asked for says whether it has the 1M-token context ("claude-opus-5-5[1m]").
        if (Str(root, Fields.RequestedModel) is { } requested)
        {
            _window = requested.Contains(LongContextMark, StringComparison.OrdinalIgnoreCase) ? LongContextWindow : DefaultContextWindow;
        }
        // More than the guessed window: the model has a larger one, the next size up (Opus 5.5 has 400k without "[1m]" in
        // its name). Taking the context itself as the window would show it full.
        if (_context > _window)
        {
            _window = ContextWindows.FirstOrDefault(size => size >= _context, _context);
        }
        _version = Str(root, Fields.Version) ?? _version;
        // Not the transcript's gitBranch: Claude Code writes "HEAD" for a folder that isn't a repo.
        _cwd = Str(root, Fields.Cwd) ?? _cwd;
        if (Str(root, Fields.Timestamp) is { } when && DateTimeOffset.TryParse(when, out var last))
        {
            _last = last;
        }
    }

    /// <summary>One reply's tokens, or the session's totals.</summary>
    private readonly record struct Tokens(long In, long Write, long Read, long Out)
    {
        public static Tokens operator +(Tokens a, Tokens b) => new(a.In + b.In, a.Write + b.Write, a.Read + b.Read, a.Out + b.Out);
        public static Tokens operator -(Tokens a, Tokens b) => new(a.In - b.In, a.Write - b.Write, a.Read - b.Read, a.Out - b.Out);
    }

    /// <summary>The transcript fields read.</summary>
    private static class Fields
    {
        public const string Timestamp = "timestamp";
        public const string Subtype = "subtype";
        public const string Type = "type";
        public const string IsSidechain = "isSidechain";
        public const string Message = "message";
        public const string Usage = "usage";
        public const string Id = "id";
        public const string Uuid = "uuid";
        public const string Model = "model";
        public const string RequestedModel = "requestedModel";
        public const string Version = "version";
        public const string Cwd = "cwd";
        public const string InputTokens = "input_tokens";
        public const string CacheWriteTokens = "cache_creation_input_tokens";
        public const string CacheReadTokens = "cache_read_input_tokens";
        public const string OutputTokens = "output_tokens";
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static long Num(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var n) ? n : 0;
}

/// <summary>Reads one session's file a little at a time (<see cref="TranscriptUsage"/>, <see cref="CodexRollout"/>).</summary>
internal interface IUsageReader
{
    /// <summary>Reads what was added since the last call; true when the usage changed.</summary>
    bool Read();

    ClaudeUsage Usage { get; }
}

/// <summary>Where an agent keeps a session's file (null until it's written), and how it's read.</summary>
internal sealed record UsageSource(Func<string, string?> Find, Func<string, string, IUsageReader> Open);

/// <summary>
/// Follows the agent session in each terminal (from its hooks, or the `claude agents` fallback) and reports its token
/// use as it grows: Claude Code's from its transcripts, Codex's from its rollout files. Every two seconds it looks at
/// the files of the sessions it follows; one that hasn't grown costs a file-size check.
/// </summary>
internal sealed partial class UsageTracker : IDisposable
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(2);

    private readonly Action<string, ClaudeUsage> _changed;
    private readonly UsageSource _source;
    private readonly Dictionary<string, (string Session, IUsageReader? Reader)> _panes = new();
    private readonly Lock _lock = new();
    private readonly Timer _timer;
    private int _ticking;

    /// <param name="changed">Called on a pool thread with a terminal's id and its session's usage.</param>
    /// <param name="projects">Claude Code's projects folder; by default ~/.claude/projects (or under CLAUDE_CONFIG_DIR).</param>
    public UsageTracker(Action<string, ClaudeUsage> changed, string? projects = null)
        : this(changed, ClaudeSource(projects ?? ProjectsDirectory()))
    {
    }

    /// <param name="changed">Called on a pool thread with a terminal's id and its session's usage.</param>
    /// <param name="source">The agent's session files.</param>
    public UsageTracker(Action<string, ClaudeUsage> changed, UsageSource source)
    {
        _changed = changed;
        _source = source;
        _timer = new Timer(_ => Tick(), null, Interval, Interval);
    }

    /// <summary>Claude Code's transcripts under a projects folder.</summary>
    public static UsageSource ClaudeSource(string projects) =>
        new(session => FindTranscript(projects, session), (path, session) => new TranscriptUsage(path, session));

    public static string ProjectsDirectory() => System.IO.Path.Combine(ClaudeCodeFiles.ConfigDirectory(), ClaudeCodeFiles.Projects);

    /// <summary>The terminal runs this session now (null or a new one starts over); its usage follows shortly.</summary>
    public void Track(string pane, string? session)
    {
        if (session is null || !SessionId().IsMatch(session))
        {
            return;
        }
        lock (_lock)
        {
            if (_panes.TryGetValue(pane, out var known) && known.Session == session)
            {
                return;
            }
            _panes[pane] = (session, null);
        }
        ThreadPool.QueueUserWorkItem(_ => Tick());
    }

    /// <summary>The terminal's session ended, or the terminal closed.</summary>
    public void Forget(string pane)
    {
        lock (_lock)
        {
            _panes.Remove(pane);
        }
    }

    /// <summary>The transcript of a session under a projects folder; null for one not written yet, or not a session id.</summary>
    public static string? FindTranscript(string projects, string session) => FindFile(projects, session, session + ".jsonl");

    /// <summary>
    /// A session's file anywhere under a folder (its newest, if there are several); null for one not written yet, or
    /// a session that isn't an id (it becomes part of the file pattern).
    /// </summary>
    public static string? FindFile(string folder, string session, string pattern)
    {
        if (!SessionId().IsMatch(session))
        {
            return null;
        }
        try
        {
            return Directory.Exists(folder)
                ? Directory.EnumerateFiles(folder, pattern, SearchOption.AllDirectories).MaxBy(File.GetLastWriteTimeUtc)
                : null;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    /// <summary>Reads every followed transcript once (the timer's work; tests call it directly).</summary>
    public void Tick()
    {
        if (Interlocked.Exchange(ref _ticking, 1) == 1)
        {
            return;
        }
        try
        {
            List<(string Pane, string Session, IUsageReader? Reader)> panes;
            lock (_lock)
            {
                panes = _panes.Select(p => (p.Key, p.Value.Session, p.Value.Reader)).ToList();
            }
            foreach (var (pane, session, known) in panes)
            {
                var reader = known;
                if (reader is null)
                {
                    if (_source.Find(session) is not { } path)
                    {
                        continue; // not written yet: Claude Code starts it with the first prompt
                    }
                    reader = _source.Open(path, session);
                    lock (_lock)
                    {
                        if (!_panes.TryGetValue(pane, out var now) || now.Session != session)
                        {
                            continue;
                        }
                        _panes[pane] = (session, reader);
                    }
                }
                if (reader.Read())
                {
                    _changed(pane, reader.Usage);
                }
            }
        }
        finally
        {
            Volatile.Write(ref _ticking, 0);
        }
    }

    public void Dispose() => _timer.Dispose();

    // Session ids are GUIDs, or OpenCode's ses_ ids; anything else isn't looked up (it becomes part of a file pattern).
    [GeneratedRegex(@"^[A-Za-z0-9_-]{8,64}$")]
    private static partial Regex SessionId();
}

/// <summary>
/// The Claude plan the user is signed in with ("pro", "max", "team"...), from `claude auth status`: that, how they sign
/// in, and the organization's id (so terminals on one account share its limits) are read; the e-mail is not.
/// </summary>
internal sealed class ClaudePlan(IProcessRunner runner)
{
    /// <summary>How long `claude auth status` may take.</summary>
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(15);

    /// <summary>The plan's name, how Claude is signed in, and the account (<see cref="ClaudeAccount"/>).</summary>
    public sealed record Info(string? Subscription, string? AuthMethod, string? Org = null, string? Billing = null);

    /// <summary>`claude auth status`: how Claude is signed in, as JSON.</summary>
    private static readonly string[] AuthStatus = ["auth", "status"];

    public async Task<Info?> ReadAsync(string claude)
    {
        try
        {
            var result = await runner.RunAsync(new ProcessRequest(claude, AuthStatus) { Timeout = Timeout }).ConfigureAwait(false);
            return Parse(result.Text);
        }
        catch (IOException)
        {
            return null;
        }
    }

    /// <summary>The longest plan or sign-in name taken from `claude auth status`.</summary>
    private const int MaxPlanText = 40;

    /// <summary>
    /// Whether Claude, started in <paramref name="folder"/>, is surely signed in so that each prompt is billed (an API
    /// key, or Bedrock or Vertex), so it has no plan limits. False when that can't be told: a long-lived subscription
    /// token, for one, names no plan either.
    /// </summary>
    public async Task<bool> PaysPerPromptAsync(string claude, string folder)
    {
        try
        {
            var result = await runner.RunAsync(new ProcessRequest(claude, AuthStatus) { Timeout = Timeout, WorkingDirectory = folder })
                .ConfigureAwait(false);
            return result.Succeeded && !result.Truncated && PaysPerPrompt(result.Text);
        }
        catch (IOException)
        {
            return false;
        }
    }

    public static bool PaysPerPrompt(string? json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json ?? "");
            return ClaudeAccount.PaysPerPrompt(doc.RootElement);
        }
        catch (JsonException)
        {
            return false;
        }
    }

    public static Info? Parse(string? json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json ?? "");
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return null;
            }
            static string? Str(JsonElement e, string name) =>
                e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && v.GetString() is { Length: > 0 and <= MaxPlanText } s ? s : null;
            var account = ClaudeAccount.FromStatus(root);
            return new Info(Str(root, "subscriptionType"), Str(root, "authMethod"), account?.Org, account?.Billing);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

/// <summary>
/// The git branch of the repo a folder is in, read from the repo's files (no git process): null when the folder
/// isn't in a repo, "detached @1a2b3c4" on a detached HEAD.
/// </summary>
internal static class GitBranch
{
    /// <summary>A worktree's or submodule's .git file: "gitdir: &lt;path&gt;".</summary>
    private const string GitDirMark = "gitdir:";
    /// <summary>How much of a detached HEAD's hash is shown, as git's short hashes are.</summary>
    private const int ShortHash = 7;

    /// <summary>What <see cref="Of"/> starts with on a detached HEAD; no branch can (its name has no space).</summary>
    public const string DetachedMark = "detached @";

    /// <param name="ceiling">A folder the search doesn't go above (tests; like GIT_CEILING_DIRECTORIES).</param>
    public static string? Of(string? folder, string? ceiling = null)
    {
        if (string.IsNullOrWhiteSpace(folder))
        {
            return null;
        }
        try
        {
            for (var dir = new DirectoryInfo(folder); dir is not null; dir = dir.Parent)
            {
                var dotGit = System.IO.Path.Combine(dir.FullName, GitCommands.DotGit);
                string? gitDir = null;
                if (Directory.Exists(dotGit))
                {
                    gitDir = dotGit;
                }
                else if (File.Exists(dotGit))
                {
                    // A worktree or submodule: "gitdir: <path>", relative to the folder holding the file.
                    var line = File.ReadLines(dotGit).FirstOrDefault() ?? "";
                    if (line.StartsWith(GitDirMark, StringComparison.Ordinal))
                    {
                        gitDir = System.IO.Path.GetFullPath(System.IO.Path.Combine(dir.FullName, line[GitDirMark.Length..].Trim()));
                    }
                }
                if (gitDir is null && ceiling is not null && string.Equals(dir.FullName.TrimEnd('\\'), System.IO.Path.GetFullPath(ceiling).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                {
                    return null;
                }
                if (gitDir is null)
                {
                    continue;
                }
                var head = System.IO.Path.Combine(gitDir, GitCommands.Head);
                if (!File.Exists(head))
                {
                    return null;
                }
                var text = File.ReadAllText(head).Trim();
                const string Ref = "ref: refs/heads/";
                return text.StartsWith(Ref, StringComparison.Ordinal) ? text[Ref.Length..]
                    : text.Length >= ShortHash && text.All(Uri.IsHexDigit) ? DetachedMark + text[..ShortHash]
                    : null;
            }
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is ArgumentException or NotSupportedException)
        {
        }
        return null;
    }
}
