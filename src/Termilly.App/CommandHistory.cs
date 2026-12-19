using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Security;

namespace Termilly.Desktop;

/// <summary>
/// Every command run in a terminal with shell integration: the command line, exit code, duration, folder and
/// terminal. Encrypted alongside the closed-session history and kept in memory once read, newest last.
/// Entries expire with the same retention setting, and nothing else limits them.
/// Commands are redacted before they're stored when Settings asks for it. Each entry has an id; commands from other
/// PCs (history sync, HistorySync.cs) also have the host that ran them.
/// </summary>
internal sealed class CommandHistory(Vault vault)
{
    private const int MaxCommandLength = 2000;

    /// <summary>An entry's fields, as the page sends them (js/history.js) and the API and assistant read them.</summary>
    public static class Fields
    {
        public const string Id = "id";
        public const string Command = "command";
        public const string ExitCode = "exitCode";
        public const string DurationMs = "durationMs";
        public const string At = "at";
        public const string Cwd = "cwd";
        public const string Terminal = "terminal";
        public const string Workspace = "workspace";
        /// <summary>The kind of shell that ran it (cmd, powershell, posix), for autocomplete; none in older entries.</summary>
        public const string Shell = "shell";
        /// <summary>The PC another entry was run on (history sync); none for this PC's own.</summary>
        public const string Host = "host";
    }

    private readonly Lock _gate = new();
    private List<JsonObject>? _entries;

    /// <summary>Goes up with every command run here, so sync knows when this PC's file needs writing.</summary>
    public int OwnVersion { get; private set; }

    /// <summary>Its file in the history folder.</summary>
    public const string FileName = "commands.tmc";
    // Each add durably replaces just the small tail. The sealed main file's digest ties it to
    // one generation, so a crash after compaction can never replay deleted commands.
    private const int BatchSize = 128;
    private string TailPath => FilePath + ".pending";
    private string? _generation;
    private int _savedCount;
    private sealed record Tail(string Generation, List<JsonObject> Entries);
    public long Bytes => Size(FilePath) + Size(TailPath);
    private static long Size(string path) => new FileInfo(path) is { Exists: true } file ? file.Length : 0;

    private string FilePath => Path.Combine(vault.HistoryDirectory, FileName);
    private byte[] Key => vault.Key ?? throw new InvalidOperationException("History is locked.");

    /// <summary>
    /// Adds a command from the page: { command, exitCode, durationMs, cwd, at, terminal, workspace, shell }. A command
    /// that's empty or too long to be one typed by hand is skipped.
    /// </summary>
    public void Add(JsonElement entry, bool redactSecrets)
    {
        var command = entry.TryGetProperty(Fields.Command, out var c) && c.ValueKind == JsonValueKind.String ? c.GetString()!.Trim() : "";
        if (command.Length == 0 || command.Length > MaxCommandLength)
        {
            return;
        }
        var node = new JsonObject
        {
            [Fields.Id] = Guid.NewGuid().ToString("N"),
            [Fields.Command] = redactSecrets ? SecretRedactor.Redact(command) : command,
            [Fields.ExitCode] = Number(entry, Fields.ExitCode),
            [Fields.DurationMs] = Number(entry, Fields.DurationMs),
            [Fields.At] = Number(entry, Fields.At) ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            [Fields.Cwd] = Text(entry, Fields.Cwd),
            [Fields.Terminal] = Text(entry, Fields.Terminal),
            [Fields.Workspace] = Text(entry, Fields.Workspace),
            [Fields.Shell] = Text(entry, Fields.Shell),
        };
        lock (_gate)
        {
            var entries = Load();
            entries.Add(node);
            if (_generation is null || entries.Count - _savedCount >= BatchSize)
            {
                Save(entries);
            }
            else
            {
                var tail = new Tail(_generation, entries.GetRange(_savedCount, entries.Count - _savedCount));
                AppPaths.WriteAtomically(TailPath, Sealed.Seal(Key, JsonSerializer.SerializeToUtf8Bytes(tail)));
            }
            OwnVersion++;
        }
    }

    /// <summary>The commands run on this PC (not ones synced from others), oldest first.</summary>
    public List<JsonObject> OwnEntries()
    {
        lock (_gate)
        {
            return Load().Where(e => e[Fields.Host] is null).Select(e => (JsonObject)e.DeepClone()).ToList();
        }
    }

    /// <summary>
    /// Adds commands another PC ran (from its sync file), skipping ids already here. Returns how many were new.
    /// </summary>
    public int Import(IEnumerable<JsonObject> incoming, string host)
    {
        lock (_gate)
        {
            var entries = Load();
            var known = entries.Select(e => e[Fields.Id].AsText()).OfType<string>().ToHashSet();
            var added = 0;
            foreach (var entry in incoming)
            {
                if (entry[Fields.Id].AsText() is not { } id || entry[Fields.Command] is null || !known.Add(id))
                {
                    continue;
                }
                var copy = (JsonObject)entry.DeepClone();
                copy[Fields.Host] = host;
                entries.Add(copy);
                added++;
            }
            if (added > 0)
            {
                entries.Sort((a, b) => (a[Fields.At].AsLong() ?? 0).CompareTo(b[Fields.At].AsLong() ?? 0));
                Save(entries);
            }
            return added;
        }
    }

    /// <summary>The commands from the last <paramref name="retentionDays"/> days, newest first, as a JSON array.</summary>
    public string List(int retentionDays)
    {
        var cutoff = Retention.CutoffMs(retentionDays);
        lock (_gate)
        {
            var entries = Load();
            var expired = entries.RemoveAll(e => (e[Fields.At].AsLong() ?? 0) < cutoff);
            if (expired > 0)
            {
                Save(entries);
            }
            return JsonSerializer.Serialize(entries.AsEnumerable().Reverse());
        }
    }

    /// <summary>Reads the commands (oldest first) while nothing changes them.</summary>
    public T Read<T>(Func<IReadOnlyList<JsonObject>, T> read)
    {
        lock (_gate)
        {
            return read(Load());
        }
    }

    /// <summary>
    /// The commands that match (all of them with <paramref name="dryRun"/> only counted): how many, and how much of the
    /// file they took (their text's share).
    /// </summary>
    public (int Count, long Bytes) RemoveWhere(Func<JsonObject, bool> match, bool dryRun)
    {
        lock (_gate)
        {
            var entries = Load();
            var gone = entries.Where(match).ToList();
            var bytes = gone.Sum(e => (long)e.ToJsonString().Length);
            if (!dryRun && gone.Count > 0)
            {
                var drop = gone.ToHashSet();
                entries.RemoveAll(drop.Contains);
                Save(entries);
            }
            return (gone.Count, bytes);
        }
    }

    /// <summary>Leave a single file readable by earlier versions on an orderly shutdown.</summary>
    public void Compact()
    {
        lock (_gate)
        {
            if (_entries is { } entries && _generation is not null && entries.Count != _savedCount)
            {
                Save(entries);
            }
        }
    }

    public void Clear()
    {
        lock (_gate)
        {
            _entries = [];
            _generation = null;
            if (File.Exists(TailPath)) { File.Delete(TailPath); }
            if (File.Exists(FilePath))
            {
                File.Delete(FilePath);
            }
        }
    }

    /// <summary>Forgets what's in memory (after the vault changed key), so the next use reads the file again.</summary>
    public void Reset()
    {
        lock (_gate)
        {
            _entries = null;
            _generation = null;
        }
    }

    private List<JsonObject> Load()
    {
        if (_entries is not null)
        {
            return _entries;
        }
        _entries = [];
        try
        {
            if (File.Exists(FilePath))
            {
                var bytes = File.ReadAllBytes(FilePath);
                if (JsonNode.Parse(Sealed.Open(Key, bytes)) is not JsonArray array)
                {
                    return _entries;
                }
                _entries.AddRange(array.OfType<JsonObject>());
                array.Clear(); // Detach the entries so removed commands can be collected.
                _generation = Convert.ToHexString(SHA256.HashData(bytes));
                _savedCount = _entries.Count;
                if (File.Exists(TailPath) &&
                    JsonSerializer.Deserialize<Tail>(Sealed.Open(Key, File.ReadAllBytes(TailPath))) is { } tail &&
                    tail.Generation == _generation)
                {
                    _entries.AddRange(tail.Entries);
                }
                // Entries from before sync had no id; they get one for good, so other PCs don't see them twice.
                var missing = _entries.Where(e => e[Fields.Id] is null).ToList();
                foreach (var entry in missing)
                {
                    entry[Fields.Id] = Guid.NewGuid().ToString("N");
                }
                if (missing.Count > 0)
                {
                    Save(_entries);
                }
            }
        }
        catch (Exception e) when (e is IOException or JsonException or CryptographicException or UnauthorizedAccessException)
        {
            // Unreadable (sealed with a key "Start fresh" replaced): start over rather than fail every command.
        }
        return _entries;
    }

    private void Save(List<JsonObject> entries)
    {
        // A failed rewrite must not leave the next add appending to an outdated generation.
        _generation = null;
        var bytes = Sealed.Seal(Key, JsonSerializer.SerializeToUtf8Bytes(entries));
        AppPaths.WriteAtomically(FilePath, bytes);
        _generation = Convert.ToHexString(SHA256.HashData(bytes));
        _savedCount = entries.Count;
        File.Delete(TailPath);
    }

    private static long? Number(JsonElement entry, string name) =>
        entry.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var n) ? n : null;

    private static string? Text(JsonElement entry, string name) =>
        entry.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
