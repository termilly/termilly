using System.IO;
using System.Text.RegularExpressions;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// The model and reasoning effort a new Codex session starts with, as Codex's files say them: a value before the
/// first [table] of Termilly's profile file (what Codex in a Termilly terminal reads over the user's config, and where
/// its own /model saves a pick), else of config.toml.
/// </summary>
internal static partial class CodexStartSettings
{
    /// <summary>Codex's settings for the two.</summary>
    public const string Model = "model";
    public const string Effort = "model_reasoning_effort";

    private const string Config = "config.toml";

    /// <summary>A setting with a text value: its name and the text.</summary>
    [GeneratedRegex("""^\s*([A-Za-z_]+)\s*=\s*["']([^"']+)["']""")]
    private static partial Regex TextLine();

    /// <summary>What a model's or an effort's name is made of: nothing that ends a TOML string or its line.</summary>
    [GeneratedRegex(@"^[A-Za-z0-9._:/-]+$")]
    private static partial Regex Name();

    /// <summary>What <paramref name="setting"/> says for every new session, or null when no file says it.</summary>
    public static string? Read(string setting, string? home = null)
    {
        home ??= CodexFiles.Home();
        return ((string[])[CodexProfile.File, Config]).Select(file => Said(Path.Combine(home, file), setting)).FirstOrDefault(value => value is not null);
    }

    private static string? Said(string path, string setting)
    {
        try
        {
            return File.ReadLines(path).TakeWhile(line => !StartsTable(line))
                .Select(line => TextLine().Match(line))
                .FirstOrDefault(m => m.Success && m.Groups[1].Value == setting)?.Groups[2].Value;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null; // no such file: the next one's, or Codex's own default
        }
    }

    private static bool StartsTable(string line) => line.TrimStart().StartsWith('[');

    /// <summary>
    /// Saves a model picked in Termilly, and its effort (null: the model's own), as the ones new sessions start with:
    /// in Termilly's profile file, as Codex's own /model does there. Codex's /model with a model after it changes the
    /// session only. False when the file isn't there (Codex doesn't run with it: an older Codex, or none started yet),
    /// can't be written, or a name isn't one.
    /// </summary>
    public static bool Save(string model, string? effort, string? home = null)
    {
        var path = Path.Combine(home ?? CodexFiles.Home(), CodexProfile.File);
        if (!Name().IsMatch(model) || (effort is not null && !Name().IsMatch(effort)))
        {
            return false;
        }
        try
        {
            if (!File.Exists(path))
            {
                return false;
            }
            var there = File.ReadAllText(path);
            var text = With(there, model, effort);
            if (text != there)
            {
                // Whole or not at all: Codex may read the file meanwhile.
                var part = $"{path}.{Environment.ProcessId}.tmp";
                File.WriteAllText(part, text);
                File.Move(part, path, overwrite: true);
            }
            return true;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return false;
        }
    }

    /// <summary>The file's text with the two set after its other values, before its first [table] and the blank line over it.</summary>
    private static string With(string text, string model, string? effort)
    {
        var lines = text.Split('\n').ToList();
        var end = lines.FindIndex(StartsTable) is var table and >= 0 ? table : lines.Count;
        var head = lines.Take(end).Where(line => !(TextLine().Match(line) is { Success: true } m && m.Groups[1].Value is Model or Effort)).ToList();
        var at = head.FindLastIndex(line => line.Length > 0) + 1;
        head.Insert(at, Line(Model, model));
        if (effort is not null)
        {
            head.Insert(at + 1, Line(Effort, effort));
        }
        return string.Join('\n', head.Concat(lines.Skip(end)));
    }

    private static string Line(string setting, string value) => $"{setting} = \"{value}\"";
}
