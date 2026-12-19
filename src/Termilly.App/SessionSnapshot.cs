using System.Buffers;
using System.Text.Json;
using Termilly.Desktop.Security;

namespace Termilly.Desktop;

/// <summary>
/// What the open terminals showed, so a restart (or a crash) can bring it back: per terminal its scrollback and the
/// agent session it ran. Written every half minute while terminals are open and once more on exit, encrypted like
/// the workspaces (session.tms), with secrets redacted when Settings asks. The page owns the shape:
/// { savedAt, tabs: { id: { lines, scroll, agentSession, agentFolder, hibernated, agentStart } } }, scroll being how
/// far back it was scrolled, agentFolder the folder the agent session resumes in and agentStart how the host starts
/// it again before the page is up (<see cref="AgentStart"/>).
/// </summary>
internal sealed class SessionSnapshot(Vault vault)
{
    /// <summary>Lines kept per terminal: its whole scrollback, as much as Settings allows (what scrolled out before is
    /// in its earlier output, EarlierOutput).</summary>
    public const int MaxLines = TerminalSettings.MaxScrollback;

    public string FilePath => vault.PathOf("session.tms");

    /// <summary>The snapshot's terminals, by id.</summary>
    public const string TabsField = "tabs";

    public void Save(JsonElement snapshot, bool redactSecrets)
    {
        if (vault.IsLocked || snapshot.ValueKind != JsonValueKind.Object)
        {
            return;
        }
        // Copy metadata directly. Only one terminal's lines need to become strings at once.
        var bytes = new ArrayBufferWriter<byte>();
        using (var writer = new Utf8JsonWriter(bytes))
        {
            writer.WriteStartObject();
            foreach (var field in snapshot.EnumerateObject())
            {
                if (!field.NameEquals(TabsField) || field.Value.ValueKind != JsonValueKind.Object)
                {
                    field.WriteTo(writer);
                    continue;
                }
                writer.WriteStartObject(TabsField);
                foreach (var tab in field.Value.EnumerateObject())
                {
                    WriteTab(writer, tab, redactSecrets);
                }
                writer.WriteEndObject();
            }
            writer.WriteEndObject();
        }
        vault.WriteSealed(FilePath, bytes.WrittenSpan, keepPrevious: true);
    }

    private static void WriteTab(Utf8JsonWriter writer, JsonProperty tab, bool redactSecrets)
    {
        if (tab.Value.ValueKind != JsonValueKind.Object)
        {
            tab.WriteTo(writer);
            return;
        }
        writer.WriteStartObject(tab.Name);
        foreach (var field in tab.Value.EnumerateObject())
        {
            if (!field.NameEquals(TerminalRecordFields.Lines) || field.Value.ValueKind != JsonValueKind.Array)
            {
                field.WriteTo(writer);
                continue;
            }
            var rows = field.Value.EnumerateArray().Skip(Math.Max(0, field.Value.GetArrayLength() - MaxLines));
            writer.WriteStartArray(TerminalRecordFields.Lines);
            var text = rows.Select(row => row.ToString());
            foreach (var line in redactSecrets ? SecretRedactor.Redact(text.ToArray()) : text)
            {
                writer.WriteStringValue(line);
            }
            writer.WriteEndArray();
        }
        writer.WriteEndObject();
    }

    /// <summary>The last snapshot; null when there's none, or it's damaged or from another key.</summary>
    public JsonDocument? Load() => vault.ReadJson(FilePath);

    /// <summary>The agent sessions the last snapshot starts again (<see cref="AgentStart"/>), by terminal.</summary>
    public IReadOnlyList<PlannedStart> AgentStarts()
    {
        using var saved = Load();
        if (saved is null || !saved.RootElement.TryGetProperty(TabsField, out var tabs) || tabs.ValueKind != JsonValueKind.Object)
        {
            return [];
        }
        var starts = new List<PlannedStart>();
        foreach (var tab in tabs.EnumerateObject())
        {
            if (tab.Value.ValueKind == JsonValueKind.Object && tab.Value.TryGetProperty(SnapshotFields.AgentStart, out var start)
                && start.ValueKind == JsonValueKind.Object && Read(start) is { } read)
            {
                starts.Add(new PlannedStart(tab.Name, read));
            }
        }
        return starts;
    }

    /// <summary>A start as the page wrote it; null when it isn't one (a damaged or older snapshot).</summary>
    private static AgentStart? Read(JsonElement start)
    {
        try
        {
            return start.Deserialize<AgentStart>(JsonSerializerOptions.Web);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
