using System.IO;
using System.Text.Json.Nodes;

namespace Termilly.Desktop.Conversations;

/// <summary>
/// Claude Code's conversations: a transcript per session in a folder per project (projects/&lt;project&gt;/&lt;session&gt;.jsonl).
/// Its subagents' transcripts sit a folder deeper, and aren't conversations of their own.
/// </summary>
internal sealed class ClaudeConversations(string projects) : IConversationSource
{
    private const string Pattern = "*.jsonl";

    private static class Fields
    {
        public const string Type = "type";
        public const string Message = "message";
        public const string Content = "content";
        public const string Model = "model";
        public const string Timestamp = "timestamp";
        public const string Cwd = "cwd";
        public const string Branch = "gitBranch";
        public const string EntryPoint = "entrypoint";
        public const string Sidechain = "isSidechain";
        public const string Meta = "isMeta";
        public const string AiTitle = "aiTitle";
        public const string CustomTitle = "customTitle";
    }

    private static class Types
    {
        public const string User = "user";
        public const string Assistant = "assistant";
        public const string AiTitle = "ai-title";
        public const string CustomTitle = "custom-title";
        public const string Text = "text";
    }

    /// <summary>How a session was started from a terminal; any other (sdk-cli for claude -p) ran without one.</summary>
    private const string Interactive = "cli";

    /// <summary>Lines worth parsing: the rest (requests, snapshots, usage) are most of the file.</summary>
    private static readonly string[] Wanted = ["\"type\":\"user\"", "\"type\":\"assistant\"", "\"type\":\"ai-title\"", "\"type\":\"custom-title\""];

    public string Agent => AgentKinds.Claude;

    public ConversationListing? List(IReadOnlyCollection<string> folders) => TranscriptLines.Sessions(
        TranscriptLines.Files(projects, Pattern, SearchOption.AllDirectories)?
            .Where(f => f.Directory?.Parent is { } parent && FolderNames.Same(Path.GetFullPath(parent.FullName), Path.GetFullPath(projects))),
        f => Path.GetFileNameWithoutExtension(f.Name));

    public Conversation? Read(ConversationFile file)
    {
        var built = new ConversationBuilder(Agent, file.Session);
        string? aiTitle = null;
        string? customTitle = null;
        foreach (var root in TranscriptLines.Objects(file.Key, Wanted))
        {
            TranscriptLines.Safely(() =>
            {
                switch (root[Fields.Type].AsText())
                {
                    case Types.User:
                        ReadUser(root, built);
                        break;
                    case Types.Assistant:
                        ReadAssistant(root, built);
                        break;
                    case Types.AiTitle:
                        aiTitle = root[Fields.AiTitle].AsText() ?? aiTitle;
                        break;
                    case Types.CustomTitle:
                        customTitle = root[Fields.CustomTitle].AsText() ?? customTitle;
                        break;
                }
            });
        }
        built.Title = customTitle ?? aiTitle;
        return built.Build();
    }

    /// <summary>Where and how the session runs, said on each of its lines.</summary>
    private static bool Common(JsonObject root, ConversationBuilder built)
    {
        if (root[Fields.Sidechain].AsBool() == true)
        {
            return false;
        }
        built.FolderOnce(root[Fields.Cwd].AsText());
        built.Branch = root[Fields.Branch].AsText() is { Length: > 0 } branch ? branch : built.Branch;
        if (root[Fields.EntryPoint].AsText() is { } entry && entry != Interactive)
        {
            built.Background = true;
        }
        return true;
    }

    private static void ReadUser(JsonObject root, ConversationBuilder built)
    {
        if (!Common(root, built) || root[Fields.Meta].AsBool() == true)
        {
            return;
        }
        var at = TranscriptLines.Time(root[Fields.Timestamp]);
        built.Add(Speaker.You, TranscriptLines.Words(root[Fields.Message]?[Fields.Content], Types.Text), at);
    }

    private static void ReadAssistant(JsonObject root, ConversationBuilder built)
    {
        if (!Common(root, built))
        {
            return;
        }
        var message = root[Fields.Message];
        built.Model = message?[Fields.Model].AsText() ?? built.Model;
        var at = TranscriptLines.Time(root[Fields.Timestamp]);
        built.Add(Speaker.Agent, TranscriptLines.Words(message?[Fields.Content], Types.Text), at);
    }
}
