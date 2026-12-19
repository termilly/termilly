using System.IO;
using System.Text.Json.Nodes;
using YamlDotNet.Core;
using YamlDotNet.RepresentationModel;
using Termilly.Desktop.Services;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// GitHub Copilot's conversations: a folder per session (session-state/&lt;session&gt;), its events in events.jsonl and
/// its name in workspace.yaml.
/// </summary>
internal sealed class CopilotConversations(string sessions) : IConversationSource
{
    private const string WorkspaceFile = "workspace.yaml";
    /// <summary>workspace.yaml's field with the session's name.</summary>
    private const string NameField = "name";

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

    public bool NamesApart => true;

    public ConversationListing? List(IReadOnlyCollection<string> folders) => TranscriptLines.Sessions(
        TranscriptLines.Files(sessions, CopilotFiles.Events, SearchOption.AllDirectories)?
            .Where(f => f.Directory?.Parent is { } parent && FolderNames.Same(Path.GetFullPath(parent.FullName), Path.GetFullPath(sessions))),
        f => f.Directory!.Name);

    public string? Title(ConversationFile file) => NameOf(Path.GetDirectoryName(file.Key)!);

    public Conversation? Read(ConversationFile file)
    {
        var built = new ConversationBuilder(Agent, file.Session);
        foreach (var root in TranscriptLines.Objects(file.Key, Wanted))
        {
            TranscriptLines.Safely(() =>
            {
                if (root[Fields.Data] is not JsonObject data)
                {
                    return;
                }
                var at = TranscriptLines.Time(root[Fields.Timestamp]);
                switch (root[Fields.Type].AsText())
                {
                    case Types.Start:
                        built.Saw(at);
                        built.FolderOnce(data[Fields.Context]?[Fields.Cwd].AsText());
                        break;
                    case Types.ContextChanged:
                        built.FolderOnce(data[Fields.Cwd].AsText());
                        break;
                    case Types.ModelChange:
                        built.Model = data[Fields.NewModel].AsText() ?? built.Model;
                        break;
                    case Types.User:
                        built.Add(Speaker.You, TranscriptLines.Words(data[Fields.Content]), at);
                        break;
                    case Types.Assistant:
                        built.Model = data[Fields.Model].AsText() ?? built.Model;
                        built.Add(Speaker.Agent, TranscriptLines.Words(data[Fields.Content]), at);
                        break;
                }
            });
        }
        built.Title = NameOf(Path.GetDirectoryName(file.Key)!);
        return built.Build();
    }

    /// <summary>The session's name from workspace.yaml: a plain line, or a block of lines when it's long.</summary>
    private static string? NameOf(string folder)
    {
        var path = Path.Combine(folder, WorkspaceFile);
        try
        {
            if (!File.Exists(path))
            {
                return null;
            }
            var yaml = new YamlStream();
            yaml.Load(new StringReader(File.ReadAllText(path)));
            return yaml.Documents.FirstOrDefault()?.RootNode is YamlMappingNode root
                && root.Children.TryGetValue(new YamlScalarNode(NameField), out var name) && name is YamlScalarNode { Value: { Length: > 0 } text }
                ? text.Split('\n', 2)[0].Trim()
                : null;
        }
        catch (Exception e) when (Storage.IsFileError(e) || e is YamlException)
        {
            return null;
        }
    }
}
