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
    /// one this wrote (its first line isn't the text's). What Codex added to the file since stays: its tables (the
    /// hooks the user told it to trust, or Codex would ask to review them at every start) and its own values (the model
    /// and effort the user picked as the default, or every start would go back to Codex's own).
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

    /// <summary>
    /// A value's line: its key, and the space before the "=". Termilly writes its own without one (key=value, as its -c
    /// values are); Codex writes key = value.
    /// </summary>
    [GeneratedRegex(@"^([^\s=#\[]+)(\s*)=")]
    private static partial Regex ValueLine();

    /// <summary>
    /// <paramref name="text"/> with what Codex added to the file <paramref name="there"/>: its own values (the model and
    /// effort its /model saved as the default, what it noted about the terminal), then its tables from the blank line
    /// before the first. Termilly's old lines go, and so does a value the new text sets: twice in a file, Codex reads none of it.
    /// </summary>
    internal static string WithCodexsOwn(string there, string text)
    {
        var tables = there.IndexOf(TableStart, StringComparison.Ordinal);
        var ours = text.Split('\n').Select(line => ValueLine().Match(line)).Where(m => m.Success).Select(m => m.Groups[1].Value).ToHashSet(StringComparer.Ordinal);
        var kept = false;
        foreach (var line in (tables >= 0 ? there[..tables] : there).Split('\n'))
        {
            if (line.Length == 0 || line.StartsWith('#'))
            {
                continue;
            }
            // A line that starts no value goes on with the one before it (an array over several lines).
            kept = ValueLine().Match(line) is { Success: true } value ? value.Groups[2].Length > 0 && !ours.Contains(value.Groups[1].Value) : kept;
            text += kept ? line + '\n' : "";
        }
        return text + (tables > 0 && there[tables - 1] == '\n' ? there[tables..] : tables >= 0 ? there[(tables + 1)..] : "");
    }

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
                text = WithCodexsOwn(there, text);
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
