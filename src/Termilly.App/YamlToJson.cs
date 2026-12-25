using System.Globalization;
using System.Text.Json.Nodes;
using YamlDotNet.Core;
using YamlDotNet.RepresentationModel;

namespace Termilly.Desktop;

/// <summary>
/// YAML to JSON: maps, lists and scalars (numbers and booleans stay as they were written). Aliases are written out, so
/// only for what <see cref="SafeYaml"/> loaded: it refuses a file that would grow without end.
/// </summary>
internal static class YamlToJson
{
    /// <summary>How YAML writes nothing, unquoted.</summary>
    private static readonly string[] YamlNulls = ["~", "null"];

    public static JsonNode? Convert(YamlNode node) => node switch
    {
        YamlMappingNode map => new JsonObject(map.Children.Select(kv =>
            KeyValuePair.Create(((YamlScalarNode)kv.Key).Value ?? "", Convert(kv.Value)))),
        YamlSequenceNode list => new JsonArray([.. list.Children.Select(Convert)]),
        // NaN and infinity stay text: JSON can't hold them, and writing it out later would throw.
        YamlScalarNode { Value: var value, Style: ScalarStyle.Plain } when double.TryParse(value, CultureInfo.InvariantCulture, out var number) && double.IsFinite(number) => JsonValue.Create(number),
        YamlScalarNode scalar => (scalar.Value is null || YamlNulls.Contains(scalar.Value)) && scalar.Style == ScalarStyle.Plain ? null : JsonValue.Create(scalar.Value),
        _ => null,
    };
}
