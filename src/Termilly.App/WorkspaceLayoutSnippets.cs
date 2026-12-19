using System.Text.Json.Nodes;
using Termilly.Desktop.Messaging;

namespace Termilly.Desktop;

/// <summary>The snippets a layout or a repository's .termilly/snippets.yml shares: read and checked.</summary>
internal static partial class WorkspaceLayout
{
    /// <summary>
    /// The snippets: list of a YAML file (a repository's .termilly/snippets.yml, or a layout's), checked as a layout's
    /// are; none when the file has none.
    /// </summary>
    public static IReadOnlyList<RepoSnippet> SnippetsOf(string yaml, List<string> warnings)
    {
        if (!TryLoad(yaml, warnings, out var root) || root is not JsonObject top || top[Keys.Snippets] is not JsonArray list)
        {
            return [];
        }
        return [.. Snippets(list, warnings).OfType<JsonObject>().Select(s => new RepoSnippet(
            s[Keys.Name]?.ToString() ?? "", s[Keys.Command]?.ToString() ?? "", s[Keys.Description]?.ToString(),
            BoolOf(s[Keys.Enter]), s[Keys.Kind]?.ToString(), BoolOf(s[Keys.Fill])))];
    }

    /// <summary>A true or false the file says; null when it says neither.</summary>
    private static bool? BoolOf(JsonNode? node) => node is JsonValue value && value.TryGetValue<bool>(out var b) ? b : null;

    /// <summary>Saved commands the team shares (js/snippets.js): name and command, optionally a description and enter: false.</summary>
    private static JsonArray Snippets(JsonArray snippets, List<string> warnings)
    {
        var list = new JsonArray();
        foreach (var s in snippets.OfType<JsonObject>().Take(MaxSnippets))
        {
            if (Text(s, Keys.Command) is not { Length: > 0 } command)
            {
                warnings.Add("A snippet without a command is left out.");
                continue;
            }
            var snippet = new JsonObject { [Keys.Name] = Text(s, Keys.Name) ?? command, [Keys.Command] = command };
            if (Text(s, Keys.Description) is { } description)
            {
                snippet[Keys.Description] = description;
            }
            // YAML gives "false" as text; JSON from the page as a boolean.
            foreach (var key in (string[])[Keys.Enter, Keys.Fill])
            {
                if (bool.TryParse(s[key]?.ToString(), out var yes))
                {
                    snippet[key] = yes;
                }
            }
            // A kind Termilly doesn't know is left out: the snippet is a command, as one without a kind is.
            if (s[Keys.Kind]?.ToString() is { } kind && SettingValues.SnippetKind.All.Contains(kind))
            {
                snippet[Keys.Kind] = kind;
            }
            list.Add(snippet);
        }
        return list;
    }
}
