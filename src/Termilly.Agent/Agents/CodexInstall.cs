using System.ComponentModel;
using System.Diagnostics;
using System.Text.RegularExpressions;

namespace Termilly.Agent;

/// <summary>The Codex installed here, as its start needs it: its version, and its config folder to write to.</summary>
internal interface ICodexInstall
{
    /// <summary>The version of the Codex at <paramref name="program"/>, or null when it can't be told.</summary>
    Version? VersionOf(string program);

    /// <summary>Codex's config folder: CODEX_HOME, or .codex in the user's home.</summary>
    string Home { get; }

    /// <summary>
    /// Writes a file there, unless it already holds this text; false when it can't be written, or a file there isn't
    /// one this wrote (its first line isn't the text's). What Codex added to the file since (its tables after the
    /// text: the hooks the user told it to trust) stays, or Codex would ask to review them at every start.
    /// </summary>
    bool Write(string path, string text);
}

/// <summary>The real one: asks Codex for its version, and writes to its folder on this computer.</summary>
internal sealed partial class CodexInstall : ICodexInstall
{
    /// <summary>The variable that moves Codex's config folder, and the folder's name in the home one otherwise.</summary>
    private const string HomeVariable = "CODEX_HOME";
    private const string HomeFolder = ".codex";

    /// <summary>Codex's option that prints its version (codex-cli 0.175.0).</summary>
    private const string VersionOption = "--version";

    /// <summary>How long Codex may take to say its version before the start goes on without it.</summary>
    private static readonly TimeSpan VersionWait = TimeSpan.FromSeconds(5);

    [GeneratedRegex(@"\d+\.\d+\.\d+")]
    private static partial Regex VersionNumber();

    public string Home => Environment.GetEnvironmentVariable(HomeVariable) is { Length: > 0 } home
        ? home
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), HomeFolder);

    public Version? VersionOf(string program)
    {
        var start = new ProcessStartInfo(program) { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true };
        start.ArgumentList.Add(VersionOption);
        try
        {
            using var process = Process.Start(start);
            if (process is null)
            {
                return null;
            }
            // Both read as they come, so a full error pipe can't stall it, and neither waited on past the limit (a
            // program it started may keep them open).
            var output = process.StandardOutput.ReadToEndAsync();
            _ = process.StandardError.ReadToEndAsync();
            if (!process.WaitForExit(VersionWait) || !output.Wait(VersionWait))
            {
                process.Kill(entireProcessTree: true);
                return null;
            }
            return VersionNumber().Match(output.Result) is { Success: true } m
                ? Version.Parse(m.Value)
                : null;
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or IOException)
        {
            return null;
        }
    }

    /// <summary>Where a table starts in a TOML file: Termilly's own lines are values, with no table among them.</summary>
    private const string TableStart = "\n[";

    public bool Write(string path, string text)
    {
        try
        {
            if (File.Exists(path))
            {
                var there = File.ReadAllText(path);
                if (!there.StartsWith(text[..(text.IndexOf('\n') is var end and >= 0 ? end : text.Length)], StringComparison.Ordinal))
                {
                    return false;
                }
                // Codex's tables, from the blank line before the first.
                var tables = there.IndexOf(TableStart, StringComparison.Ordinal);
                text += tables > 0 && there[tables - 1] == '\n' ? there[tables..] : tables >= 0 ? there[(tables + 1)..] : "";
                if (there == text)
                {
                    return true;
                }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            // Whole or not at all: two Codex terminals starting at once write the same text.
            var part = $"{path}.{Environment.ProcessId}.tmp";
            File.WriteAllText(part, text);
            File.Move(part, path, overwrite: true);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }
}
