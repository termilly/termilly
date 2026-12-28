using System.IO;
using System.Text.Json;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// Who answers what a Codex session asks: the user, or Codex's own reviewer (approvals_reviewer in its settings). Its
/// PermissionRequest hook is the same for both, so the session's rollout tells: each turn writes its settings there.
/// </summary>
internal static class CodexReviewer
{
    private const int Chunk = 1 << 20;
    /// <summary>A line this long is a picture or a tool's output, never a turn's settings: let go of unread.</summary>
    private const int MaxLine = 4 << 20;
    private const byte NewLine = (byte)'\n';

    private const string TurnContext = "turn_context";
    private const string SettingsApplied = "thread_settings_applied";

    /// <summary>Codex's names for its reviewer, the second one from before it was renamed.</summary>
    private static readonly string[] Itself = ["auto_review", "guardian_subagent"];
    private static readonly byte[] TurnMark = "\"turn_context\""u8.ToArray();
    private static readonly byte[] SettingsMark = "\"thread_settings_applied\""u8.ToArray();

    /// <summary>
    /// Whether Codex's reviewer decides in the session's last turn. Settings changed since that turn began must say so
    /// too, as they may hold from now on or from the next turn. False when it can't be told: then the user is asked.
    /// </summary>
    public static bool Decides(string? rollout)
    {
        if (rollout is null)
        {
            return false;
        }
        try
        {
            using var file = new FileStream(rollout, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return LastTurnSays(file);
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return false;
        }
    }

    /// <summary>Reads the file's lines from its end, as a long session is many megabytes and the last turn is what counts.</summary>
    private static bool LastTurnSays(FileStream file)
    {
        byte[] rest = [];
        for (var end = file.Length; end > 0;)
        {
            var size = (int)Math.Min(Chunk, end);
            end -= size;
            var bytes = new byte[size + rest.Length];
            file.Seek(end, SeekOrigin.Begin);
            file.ReadExactly(bytes, 0, size);
            rest.CopyTo(bytes, size);
            var left = bytes.AsSpan();
            for (int at; (at = left.LastIndexOf(NewLine)) >= 0; left = left[..at])
            {
                if (Says(left[(at + 1)..]) is { } said)
                {
                    return said;
                }
            }
            // The line that starts before this chunk; one too long is dropped, and what's left of it isn't JSON.
            rest = left.Length <= MaxLine ? left.ToArray() : [];
        }
        return Says(rest) == true;
    }

    /// <summary>What a line settles: a turn's settings say who decides, later ones only that it's the user; null for nothing.</summary>
    private static bool? Says(ReadOnlySpan<byte> line)
    {
        if (line.IndexOf(TurnMark) < 0 && line.IndexOf(SettingsMark) < 0)
        {
            return null;
        }
        bool? said = null;
        EventLine.Read(line, Fields.Payload, (type, payload, _) =>
        {
            if (type == TurnContext)
            {
                said = IsItself(payload);
            }
            else if (Json.Str(payload, Fields.Type) == SettingsApplied && payload.TryGetProperty(Fields.Settings, out var settings)
                && settings.ValueKind == JsonValueKind.Object && !IsItself(settings))
            {
                said = false;
            }
            return said is not null;
        });
        return said;
    }

    private static bool IsItself(JsonElement settings) => Itself.Contains(Json.Str(settings, Fields.Reviewer));

    /// <summary>The rollout fields read.</summary>
    private static class Fields
    {
        public const string Type = "type";
        public const string Payload = "payload";
        public const string Settings = "thread_settings";
        public const string Reviewer = "approvals_reviewer";
    }
}
