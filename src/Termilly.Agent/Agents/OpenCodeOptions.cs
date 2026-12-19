using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Agent;

/// <summary>
/// Whether an OpenCode knows --standalone, which Termilly starts a session with (OpenCodeStarter). One that doesn't
/// (1.19.6, the newest npm has) takes it for an unknown option: it prints its help and quits, so the terminal never gets
/// OpenCode at all. Its own help says which it is, asked once for each program and kept until the program changes (an
/// update): asking takes a moment, every start mustn't.
/// </summary>
/// <param name="cacheFile">Where the answers are kept.</param>
/// <param name="help">Runs the program's --help and gives what it printed; null when it couldn't be run in time.</param>
internal sealed class OpenCodeOptions(string cacheFile, Func<string, string?> help)
{
    /// <summary>How long the help may take: a first start of a new version unpacks itself first.</summary>
    private static readonly TimeSpan HelpTimeout = TimeSpan.FromSeconds(10);
    private const string HelpOption = "--help";

    /// <summary>The helper's: the answers beside its settings file, the help asked of the real program.</summary>
    public static OpenCodeOptions ForThisUser(string settingsFile) =>
        new(Path.Combine(Path.GetDirectoryName(settingsFile) ?? "", "opencode-options.json"), RunHelp);

    /// <summary>
    /// Whether <paramref name="program"/> knows --standalone. One whose help can't be read is taken to know it, as every
    /// OpenCode Termilly was made for does, and is asked again next time.
    /// </summary>
    public bool KnowsStandalone(string program)
    {
        var key = KeyOf(program);
        var known = Read();
        if (key is not null && known[key] is JsonValue value && value.TryGetValue<bool>(out var answer))
        {
            return answer;
        }
        if (help(program) is not { } printed)
        {
            return true;
        }
        var knows = printed.Contains(OpenCodeStarter.Standalone, StringComparison.Ordinal);
        if (key is not null)
        {
            // Only the program in use now: an answer about another (the version before an update) is no use any more.
            Write(new JsonObject { [key] = knows });
        }
        return knows;
    }

    /// <summary>The program as it is now: its path, size and when it was written, which an update changes.</summary>
    private static string? KeyOf(string program)
    {
        try
        {
            var file = new FileInfo(program);
            return file.Exists ? $"{file.FullName}|{file.Length}|{file.LastWriteTimeUtc.Ticks}" : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }

    private JsonObject Read()
    {
        try
        {
            return File.Exists(cacheFile) && JsonNode.Parse(File.ReadAllText(cacheFile)) is JsonObject known ? known : [];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return [];
        }
    }

    private void Write(JsonObject known)
    {
        try
        {
            File.WriteAllText(cacheFile, known.ToJsonString());
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Not kept: asked again next time.
        }
    }

    /// <summary>The program's help, both streams (OpenCode prints it on stderr); null when it didn't finish in time.</summary>
    private static string? RunHelp(string program)
    {
        try
        {
            var start = new ProcessStartInfo(program, HelpOption)
            {
                UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true,
            };
            using var process = Process.Start(start);
            if (process is null)
            {
                return null;
            }
            process.StandardInput.Close();
            var output = process.StandardOutput.ReadToEndAsync();
            var errors = process.StandardError.ReadToEndAsync();
            if (!process.WaitForExit(HelpTimeout))
            {
                process.Kill(entireProcessTree: true);
                return null;
            }
            return output.Result + errors.Result;
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException or InvalidOperationException)
        {
            return null;
        }
    }
}
