using System.IO;
using YamlDotNet.Core;
using YamlDotNet.RepresentationModel;

namespace Termilly.Desktop;

/// <summary>
/// The one way YAML is read. A file comes with a repository, so it can be anyone's: aliases let a few lines contain
/// themselves, or grow without end, and reading those would hang or end the app.
/// </summary>
internal static class SafeYaml
{
    /// <exception cref="YamlException">It isn't valid YAML, or holds too much (see <see cref="YamlExpansion"/>).</exception>
    public static YamlStream Load(string yaml)
    {
        // Before loading, not after: YamlStream itself hashes and compares keys with every alias in them followed.
        new YamlExpansion(new Parser(new StringReader(yaml))).Check();
        var stream = new YamlStream();
        stream.Load(new StringReader(yaml));
        return stream;
    }
}
