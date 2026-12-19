using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Termilly.Desktop.Security;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>How long history is kept (Settings › Privacy › Keep history for): the oldest moment still kept.</summary>
internal static class Retention
{
    /// <summary>Unix milliseconds: what's older goes. Forever keeps everything.</summary>
    public static long CutoffMs(int days) => days == SettingValues.HistoryDays.Forever
        ? long.MinValue
        : DateTimeOffset.UtcNow.AddDays(-days).ToUnixTimeMilliseconds();
}

/// <summary>
/// A terminal as the page saves it, in the closed-session history (HistoryStore) and the session snapshot
/// (SessionSnapshot): the fields read here.
/// </summary>
internal static class TerminalRecordFields
{
    public const string Id = "id";
    /// <summary>Its last lines of output.</summary>
    public const string Lines = "lines";
}

/// <summary>
/// Closed terminal sessions (name, tags, shell and saved scrollback), one encrypted file each under
/// %LOCALAPPDATA%\Termilly\history. Entries expire after the user's retention setting (Forever: never); nothing
/// else limits them. Nothing leaves the machine.
/// </summary>
internal sealed partial class HistoryStore(Vault vault)
{
    // The sidebar and palette only need the last screen until a search or reopen.
    private const int PreviewLines = 22;
    private const string OutputCount = "outputCount";
    private readonly Lock _gate = new();
    private readonly Dictionary<string, (DateTime Written, Entry Preview)> _index = [];
    private byte[]? _indexKey;
    private const string Extension = ".tmh";

    private string Folder => vault.HistoryDirectory;
    private byte[] Key => vault.Key ?? throw new InvalidOperationException("History is locked.");

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")]
    private static partial Regex ValidId();

    public void Add(JsonElement entry, bool redactSecrets)
    {
        var id = entry.TryGetProperty(TerminalRecordFields.Id, out var idProp) ? idProp.GetString() : null;
        if (id is null || !ValidId().IsMatch(id))
        {
            return;
        }

        var json = entry.GetRawText();
        if (redactSecrets && JsonNode.Parse(json) is JsonObject node && node[TerminalRecordFields.Lines] is JsonArray lines)
        {
            var redacted = SecretRedactor.Redact(lines.Select(l => l.AsText() ?? "").ToList());
            node[TerminalRecordFields.Lines] = new JsonArray(redacted.Select(l => (JsonNode?)l).ToArray());
            json = node.ToJsonString();
        }
        Write(id, json);
    }

    /// <summary>All live entries as a JSON array, newest first. Prunes expired entries.</summary>
    public JsonDocument List(int retentionDays, bool preview = false)
    {
        var array = new StringBuilder("[");
        array.AppendJoin(',', Entries(retentionDays, preview).Select(e => e.Json));
        array.Append(']');
        return JsonDocument.Parse(array.ToString());
    }

    /// <summary>A closed terminal as kept: its id, when it closed, its JSON and its file's size.</summary>
    public sealed record Entry(string Id, long ClosedAt, string Json, long Bytes);

    private static string Preview(JsonElement root, string original)
    {
        if (!root.TryGetProperty(TerminalRecordFields.Lines, out var lines) || lines.ValueKind != JsonValueKind.Array ||
            lines.GetArrayLength() <= PreviewLines)
        {
            return original;
        }

        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            foreach (var property in root.EnumerateObject())
            {
                if (!property.NameEquals(TerminalRecordFields.Lines) && !property.NameEquals(OutputCount))
                {
                    property.WriteTo(writer);
                }
            }
            writer.WriteNumber(OutputCount, lines.GetArrayLength());
            writer.WriteStartArray(TerminalRecordFields.Lines);
            foreach (var line in lines.EnumerateArray().Skip(lines.GetArrayLength() - PreviewLines))
            {
                line.WriteTo(writer);
            }
            writer.WriteEndArray();
            writer.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.GetBuffer(), 0, (int)buffer.Length);
    }

    /// <summary>Never restore a truncated preview if the full file is gone or no longer readable.</summary>
    public string[]? Output(string id, int retentionDays)
    {
        if (!ValidId().IsMatch(id) || vault.IsLocked)
        {
            return null;
        }
        try
        {
            using var doc = JsonDocument.Parse(Sealed.Open(Key, File.ReadAllBytes(PathOf(id))));
            var root = doc.RootElement;
            if (ClosedAt(root) >= Retention.CutoffMs(retentionDays) &&
                root.TryGetProperty(TerminalRecordFields.Lines, out var lines) && lines.ValueKind == JsonValueKind.Array)
            {
                return lines.EnumerateArray().Select(line => line.ToString()).ToArray();
            }
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is JsonException or CryptographicException)
        {
            // The file may have been cleared since the list was shown.
        }
        return null;
    }

    private static long ClosedAt(JsonElement root) =>
        root.TryGetProperty("closedAt", out var c) && c.TryGetInt64(out var v) ? v : 0;

    /// <summary>All live entries, newest first. Prunes expired entries.</summary>
    public List<Entry> Entries(int retentionDays, bool preview = false)
    {
        lock (_gate)
        {
            if (!ReferenceEquals(_indexKey, Key))
            {
                _index.Clear();
                _indexKey = Key;
            }
            return ReadEntries(retentionDays, preview);
        }
    }

    private List<Entry> ReadEntries(int retentionDays, bool preview)
    {
        var entries = new List<Entry>();
        if (Directory.Exists(Folder))
        {
            var cutoff = Retention.CutoffMs(retentionDays);
            foreach (var file in Directory.EnumerateFiles(Folder, "*" + Extension))
            {
                try
                {
                    var info = new FileInfo(file);
                    var id = Path.GetFileNameWithoutExtension(file);
                    var written = info.LastWriteTimeUtc;
                    if (preview && _index.TryGetValue(id, out var cached) && cached.Written == written &&
                        cached.Preview.Bytes == info.Length && cached.Preview.ClosedAt >= cutoff)
                    {
                        entries.Add(cached.Preview);
                        continue;
                    }
                    var json = Sealed.OpenText(Key, File.ReadAllBytes(file));
                    using var doc = JsonDocument.Parse(json);
                    var closedAt = ClosedAt(doc.RootElement);
                    if (closedAt < cutoff)
                    {
                        File.Delete(file);
                        continue;
                    }
                    var entry = new Entry(id, closedAt, preview ? Preview(doc.RootElement, json) : json, info.Length);
                    entries.Add(entry);
                    if (preview)
                    {
                        _index[id] = (written, entry);
                    }
                }
                catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException or CryptographicException)
                {
                    // Skip unreadable entries; they are retried (or expire) next time.
                }
            }
        }

        PruneIndex(entries);
        entries.Sort((a, b) => b.ClosedAt.CompareTo(a.ClosedAt));
        return entries;
    }

    private void PruneIndex(List<Entry> entries)
    {
        if (_index.Count > 0)
        {
            var ids = entries.Select(e => e.Id).ToHashSet();
            foreach (var id in _index.Keys.Where(id => !ids.Contains(id)).ToList())
            {
                _index.Remove(id);
            }
        }
    }

    /// <summary>Writes an entry again as given (its output taken out: History › Free up space).</summary>
    public void Replace(string id, string json)
    {
        if (ValidId().IsMatch(id) && File.Exists(PathOf(id)))
        {
            Write(id, json);
        }
    }

    private void Write(string id, string json)
    {
        lock (_gate)
        {
            AppPaths.WriteAtomically(PathOf(id), Sealed.Seal(Key, json));
            _index.Remove(id);
        }
    }

    public void Delete(string id)
    {
        if (ValidId().IsMatch(id))
        {
            lock (_gate)
            {
                _index.Remove(id);
                TryDelete(id);
            }
        }
    }

    public void Clear()
    {
        lock (_gate)
        {
            _index.Clear();
            if (Directory.Exists(Folder))
            {
                foreach (var file in Directory.EnumerateFiles(Folder, "*" + Extension))
                {
                    File.Delete(file);
                }
            }
        }
    }

    private string PathOf(string id) => Path.Combine(Folder, id + Extension);

    private void TryDelete(string id)
    {
        try
        {
            File.Delete(PathOf(id));
        }
        catch (IOException)
        {
        }
    }
}
