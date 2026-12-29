using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Termilly.Desktop.Security;

namespace Termilly.Desktop;

/// <summary>A prompt's short line, by the prompt's hash, and when it was made (Unix ms).</summary>
internal sealed record StoredPromptLine(string Prompt, string Line, long At);

/// <summary>
/// The short lines agents gave prompts, so none is asked for twice: kept in the vault as long as history is, and cleared
/// with it. The prompts themselves aren't in it.
/// </summary>
internal sealed class PromptLineStore(Vault vault)
{
    private const string FileName = "promptlines.tmw";
    /// <summary>At most this many are kept (the newest).</summary>
    public const int MaxKept = 5000;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly Lock _lock = new();
    private Dictionary<string, StoredPromptLine>? _lines;

    /// <summary>How often they were cleared: a line asked for before that isn't kept after it.</summary>
    public int Clears { get; private set; }

    private string FilePath => vault.PathOf(FileName);

    /// <summary>The line of each prompt, null for one that has none, or an older one than history keeps (or while history is locked).</summary>
    public IReadOnlyList<string?> Of(IReadOnlyList<string> prompts, int retentionDays)
    {
        if (vault.IsLocked)
        {
            return new string?[prompts.Count];
        }
        lock (_lock)
        {
            var lines = Load();
            if (Expire(lines, retentionDays))
            {
                Save();
            }
            return prompts.Select(p => lines.GetValueOrDefault(HashOf(p))?.Line).ToArray();
        }
    }

    /// <summary>Keeps prompts' lines (not while history is locked, or when it was cleared since <paramref name="clears"/> was read); older ones than history keeps, and the oldest past the limit, go.</summary>
    public void Add(IReadOnlyList<(string Prompt, string Line)> made, int retentionDays, int clears, DateTimeOffset? at = null)
    {
        if (vault.IsLocked || made.Count == 0)
        {
            return;
        }
        var now = (at ?? DateTimeOffset.UtcNow).ToUnixTimeMilliseconds();
        lock (_lock)
        {
            if (clears != Clears)
            {
                return;
            }
            var added = made.Select(m => new StoredPromptLine(HashOf(m.Prompt), m.Line, now));
            _lines = Load().Values.Concat(added).GroupBy(l => l.Prompt).Select(g => g.Last())
                .OrderBy(l => l.At).TakeLast(MaxKept).ToDictionary(l => l.Prompt);
            Expire(_lines, retentionDays);
            Save();
        }
    }

    /// <summary>Forgets them all (history cleared).</summary>
    public void Clear()
    {
        lock (_lock)
        {
            Clears++;
            _lines = [];
            Save();
        }
    }

    /// <summary>Drops what's older than history keeps; whether any was.</summary>
    private static bool Expire(Dictionary<string, StoredPromptLine> lines, int retentionDays)
    {
        var cutoff = Retention.CutoffMs(retentionDays);
        var old = lines.Values.Where(l => l.At < cutoff).Select(l => l.Prompt).ToArray();
        foreach (var prompt in old)
        {
            lines.Remove(prompt);
        }
        return old.Length > 0;
    }

    private static string HashOf(string prompt) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(prompt)));

    private Dictionary<string, StoredPromptLine> Load()
    {
        if (_lines is null)
        {
            using var doc = vault.ReadJson(FilePath);
            _lines = (doc?.RootElement.Deserialize<List<StoredPromptLine>>(Json) ?? []).ToDictionary(l => l.Prompt);
        }
        return _lines;
    }

    private void Save() => vault.WriteSealed(FilePath, JsonSerializer.Serialize(_lines!.Values, Json));
}
