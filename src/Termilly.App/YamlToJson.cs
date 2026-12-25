using System.Globalization;
using System.Text.Json.Nodes;
using YamlDotNet.Core;
using YamlDotNet.RepresentationModel;

namespace Termilly.Desktop;

/// <summary>
/// YAML to JSON: maps, lists and scalars (numbers and booleans stay as they were written). A file comes with a repository,
/// so it can be anyone's: an alias lets a few lines contain themselves, or grow without end, which would end the app.
/// One conversion each: it counts what it made.
/// </summary>
internal sealed class YamlToJson
{
    /// <summary>Far more than a layout or snippets file has.</summary>
    private const int MaxDepth = 64;
    private const int MaxNodes = 20_000;

    /// <summary>How YAML writes nothing, unquoted.</summary>
    private static readonly string[] YamlNulls = ["~", "null"];

    private int _nodes;

    /// <exception cref="YamlException">It goes too deep, or holds too much.</exception>
    public JsonNode? Convert(YamlNode node) => Convert(node, 0);

    private JsonNode? Convert(YamlNode node, int depth)
    {
        if (depth > MaxDepth || ++_nodes > MaxNodes)
        {
            throw new YamlException(node.Start, node.End, "It holds too much, or a part of it contains itself.");
        }
        return node switch
        {
            YamlMappingNode map => new JsonObject(map.Children.Select(kv =>
                KeyValuePair.Create(((YamlScalarNode)kv.Key).Value ?? "", Convert(kv.Value, depth + 1)))),
            YamlSequenceNode list => new JsonArray([.. list.Children.Select(item => Convert(item, depth + 1))]),
            YamlScalarNode { Value: var value, Style: ScalarStyle.Plain } when double.TryParse(value, CultureInfo.InvariantCulture, out var number) => JsonValue.Create(number),
            YamlScalarNode scalar => (scalar.Value is null || YamlNulls.Contains(scalar.Value)) && scalar.Style == ScalarStyle.Plain ? null : JsonValue.Create(scalar.Value),
            _ => null,
        };
    }
}
