using System.Globalization;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>Reading an agent's transcript: a JSON object per line, written while the agent runs.</summary>
internal static partial class TranscriptLines
{
    /// <summary>What separates a field's name from its value: nothing in the agents' own lines, a space in some writers'.</summary>
    private const string Compact = "\":\"";
    private const string Spaced = "\": \"";
    /// <summary>The fields of a content block, as Claude Code and Codex write them.</summary>
    private const string TypeField = "type";
    private const string TextField = "text";

    /// <summary>Its lines; the agent may be writing it, so it's opened to share.</summary>
    public static IEnumerable<string> Read(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var reader = new StreamReader(stream, Encoding.UTF8);
        while (reader.ReadLine() is { } line)
        {
            yield return line;
        }
    }

    /// <summary>
    /// The objects of the lines that have one of <paramref name="wanted"/> in them: most of a transcript is lines
    /// search doesn't need (requests, snapshots, usage), not worth parsing.
    /// </summary>
    public static IEnumerable<JsonObject> Objects(string path, IReadOnlyList<string> wanted)
    {
        var marks = wanted.Concat(wanted.Select(w => w.Replace(Compact, Spaced, StringComparison.Ordinal))).Distinct().ToArray();
        foreach (var line in Read(path))
        {
            if (marks.Any(w => line.Contains(w, StringComparison.Ordinal)) && Parse(line) is { } root)
            {
                yield return root;
            }
        }
    }

    /// <summary>A line's object; null for a line cut off mid-write or that isn't an object.</summary>
    public static JsonObject? Parse(string line)
    {
        try
        {
            return JsonNode.Parse(line) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>A file as a conversation's place: read again once its size or time changes.</summary>
    public static ConversationFile FileOf(FileInfo file, string session) =>
        new(file.FullName, session, file.Length, file.LastWriteTimeUtc.Ticks);

    /// <summary>Files as conversations' places, each named by its session; those whose name isn't a session id are left out.</summary>
    public static ConversationListing? Sessions(IEnumerable<FileInfo>? files, Func<FileInfo, string> session) =>
        files is null ? null : new(files.Select(f => FileOf(f, session(f))).Where(f => FolderNames.IsSessionId(f.Session)).ToArray());

    /// <summary>An ISO time as Unix milliseconds.</summary>
    public static long? Time(JsonNode? value) =>
        value is JsonValue v && v.TryGetValue<string>(out var text)
        && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at)
            ? at.ToUnixTimeMilliseconds()
            : null;



    /// <summary>
    /// The words of a message's content: the content itself when it's a string, else its blocks of the given types
    /// joined. Text an agent adds to a prompt (its context, reminders, a command's caveat) starts with a tag, and is left out.
    /// </summary>
    public static string? Words(JsonNode? content, params string[] blockTypes)
    {
        if (content.AsText() is { } plain)
        {
            return IsAdded(plain) ? null : plain;
        }
        if (content is not JsonArray blocks)
        {
            return null;
        }
        var parts = blocks.OfType<JsonObject>()
            .Where(b => b[TypeField].AsText() is { } type && blockTypes.Contains(type))
            .Select(b => b[TextField].AsText())
            .Where(t => t is not null && !IsAdded(t))
            .ToArray();
        return parts.Length == 0 ? null : string.Join("\n\n", parts);
    }

    /// <summary>
    /// Text the agent or Termilly put there, not the user: it opens with one of the agents' own tags
    /// (&lt;environment_context&gt;, &lt;command-name&gt;, &lt;system-reminder&gt;…). A prompt that starts with other markup is the user's.
    /// </summary>
    public static bool IsAdded(string text) => AddedTag().IsMatch(text);

    [GeneratedRegex(@"^\s*<(environment_context|user_instructions|turn_aborted|user_shell_command|current_datetime|command-name|command-message|command-args|local-command-(stdout|stderr|caveat)|system-reminder|task-notification|bash-(input|stdout|stderr)|user-prompt-submit-hook)[\s>/]")]
    private static partial Regex AddedTag();

    /// <summary>The files under a folder matching a pattern; none when the folder isn't there or can't be read.</summary>
    /// <summary>Null when the folder is there but couldn't be read: the conversations in it aren't gone.</summary>
    public static FileInfo[]? Files(string folder, string pattern, SearchOption depth)
    {
        if (!Directory.Exists(folder))
        {
            return [];
        }
        try
        {
            return new DirectoryInfo(folder).EnumerateFiles(pattern, new EnumerationOptions
            {
                RecurseSubdirectories = depth == SearchOption.AllDirectories,
                IgnoreInaccessible = true,
            }).ToArray();
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    /// <summary>
    /// Runs one line's reading: a line shaped other than the agent writes it (a field of another type) is skipped, and
    /// the rest of the conversation is still read.
    /// </summary>
    public static void Safely(Action read)
    {
        try
        {
            read();
        }
        catch (Exception e) when (e is InvalidOperationException or FormatException)
        {
            // Not as the agent writes it: this line has nothing for search.
        }
    }
}
