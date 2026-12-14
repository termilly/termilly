using System.IO;
using System.Text.Json.Nodes;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// GitHub Copilot's conversations: a folder per session (session-state/&lt;session&gt;), its events in events.jsonl and
/// its name in workspace.yaml.
/// </summary>
internal sealed class CopilotConversations(string sessions) : IConversationSource
{
    private const string WorkspaceFile = "workspace.yaml";
    /// <summary>workspace.yaml's line with the session's name.</summary>
    private const string NameLine = "name:";

    private static class Fields
    {
        public const string Type = "type";
        public const string Data = "data";
        public const string Timestamp = "timestamp";
        public const string Context = "context";
        public const string Cwd = "cwd";
        public const string Content = "content";
        public const string Model = "model";
        public const string NewModel = "newModel";
    }

    private static class Types
    {
        public const string Start = "session.start";
        public const string ContextChanged = "session.context_changed";
        public const string ModelChange = "session.model_change";
        public const string User = "user.message";
        public const string Assistant = "assistant.message";
    }

    private static readonly string[] Wanted = ["\"type\":\"session.", "\"type\":\"user.message\"", "\"type\":\"assistant.message\""];

    public string Agent => AgentKinds.Copilot;

    public IReadOnlyList<ConversationFile> List(IReadOnlyCollection<string> folders) =>
        TranscriptLines.Files(sessions, CopilotFiles.Events, SearchOption.AllDirectories)
            .Where(f => f.Directory?.Parent is { } parent && Path.GetFullPath(parent.FullName) == Path.GetFullPath(sessions))
            .Select(f => TranscriptLines.FileOf(f, f.Directory!.Name))
            .ToArray();

    public Conversation? Read(ConversationFile file)
    {
        var built = new ConversationBuilder(Agent, file.Session);
        foreach (var root in TranscriptLines.Objects(file.Key, Wanted))
        {
            if (root[Fields.Data] is not JsonObject data)
            {
                continue;
            }
            var at = TranscriptLines.Time(root[Fields.Timestamp]);
            switch (TranscriptLines.Text(root[Fields.Type]))
            {
                case Types.Start:
                    built.Saw(at);
                    built.FolderOnce(TranscriptLines.Text(data[Fields.Context]?[Fields.Cwd]));
                    break;
                case Types.ContextChanged:
                    built.FolderOnce(TranscriptLines.Text(data[Fields.Cwd]));
                    break;
                case Types.ModelChange:
                    built.Model = TranscriptLines.Text(data[Fields.NewModel]) ?? built.Model;
                    break;
                case Types.User:
                    built.Add(Speaker.You, TranscriptLines.Words(data[Fields.Content]), at);
                    break;
                case Types.Assistant:
                    built.Model = TranscriptLines.Text(data[Fields.Model]) ?? built.Model;
                    built.Add(Speaker.Agent, TranscriptLines.Words(data[Fields.Content]), at);
                    break;
            }
        }
        built.Title = NameOf(Path.GetDirectoryName(file.Key)!);
        return built.Build();
    }

    /// <summary>The session's name from workspace.yaml: one plain line, so no YAML reader for it.</summary>
    private static string? NameOf(string folder)
    {
        var path = Path.Combine(folder, WorkspaceFile);
        try
        {
            return File.Exists(path)
                ? File.ReadLines(path).FirstOrDefault(l => l.StartsWith(NameLine, StringComparison.Ordinal))?[NameLine.Length..].Trim()
                : null;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }
}
