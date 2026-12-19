extern alias agent;

using System.IO;
using agent::Termilly.Agent;

namespace Termilly.Desktop.Tests;

/// <summary>A Codex install as a test has it: its version (null: one that can't be told), and the files written to its folder.</summary>
internal sealed class FakeCodexInstall(Version? version, bool writes = true) : ICodexInstall
{
    public Dictionary<string, string> Written { get; } = [];
    public List<string> Asked { get; } = [];
    public string Home => Path.Combine("home", ".codex");

    public Version? VersionOf(string program)
    {
        Asked.Add(program);
        return version;
    }

    public bool Write(string path, string text)
    {
        if (writes)
        {
            Written[path] = text;
        }
        return writes;
    }
}
