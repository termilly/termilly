using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>
/// The user's own groups in Termilly's sidebar (js/owngroupsagent.js): an agent reads what the user wants in each, in
/// their words, and adds items. It never removes one or changes a group.
/// </summary>
internal static partial class Mcp
{
    private const string ListSidebarGroups = "list_sidebar_groups";
    private const string AddToSidebarGroup = "add_to_sidebar_group";

    private static readonly Dictionary<string, string> GroupToolMethods = new()
    {
        [ListSidebarGroups] = ApiMethods.Groups,
        [AddToSidebarGroup] = ApiMethods.GroupAdd,
    };

    private static IEnumerable<JsonNode> GroupTools()
    {
        yield return Tool(ListSidebarGroups, "Lists the groups the user made in Termilly's sidebar: name, when to add to it, and the user's instructions for what goes in. Read it when the user names a group you have no instructions for.", Properties());
        var item = Properties((ApiFields.Group, Types.String, "The group's name"), (ApiFields.Title, Types.String, "The row's name, as the group's instructions say"), (ApiFields.Text, Types.String, "What shows once the row is opened"));
        item[ApiFields.Links] = ListOf(Types.String, "What it leads to, the main one first: a whole web address (Termilly shows it short), a path to a file or folder, 'notepad:' or 'terminal:' with a name or id, or 'terminal:this' for your own terminal");
        yield return Tool(AddToSidebarGroup, "Adds an item to one of the user's groups in Termilly's sidebar, when that group's instructions or the user ask for it. Give a title, a text, links, or any of them: what the instructions ask for, nothing more. An item with the same first link is updated. A link that leads nowhere comes back with the reason, and nothing is added.",
            item, [ApiFields.Group]);
    }
}
