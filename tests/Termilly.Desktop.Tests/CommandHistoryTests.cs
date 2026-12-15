using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Security;

namespace Termilly.Desktop.Tests;

public sealed class CommandHistoryTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    private readonly Vault _vault;
    private readonly CommandHistory _history;

    public CommandHistoryTests()
    {
        _vault = Vault.Open(_dir);
        _history = new CommandHistory(_vault);
    }

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static JsonElement Entry(string command, int? exitCode = 0, long? at = null) =>
        JsonElement.Parse(new JsonObject
        {
            ["command"] = command, ["exitCode"] = exitCode, ["durationMs"] = 1200, ["cwd"] = @"C:\dev",
            ["at"] = at ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), ["terminal"] = "PowerShell", ["workspace"] = "api",
        }.ToJsonString());

    [Fact]
    public void Commands_are_kept_encrypted_newest_first_and_survive_a_restart()
    {
        _history.Add(Entry("npm test", 1), redactSecrets: false);
        _history.Add(Entry("git status"), redactSecrets: false);
        _history.Reset(); // as after a restart: read back from the file

        var list = JsonNode.Parse(_history.List(30))!.AsArray();
        Assert.Equal(["git status", "npm test"], list.Select(e => e!["command"]!.GetValue<string>()));
        Assert.Equal(1, list[1]!["exitCode"]!.GetValue<int>());
        Assert.DoesNotContain("npm test", File.ReadAllText(Path.Combine(_vault.HistoryDirectory, "commands.tmc")));
    }

    [Fact]
    public void Secrets_are_redacted_and_blank_or_huge_commands_skipped()
    {
        _history.Add(Entry("net user admin Hunter2Secret! /add"), redactSecrets: true);
        _history.Add(Entry("   "), redactSecrets: false);
        _history.Add(Entry(new string('x', 3000)), redactSecrets: false);

        var only = Assert.Single(JsonNode.Parse(_history.List(30))!.AsArray());
        Assert.DoesNotContain("Hunter2Secret!", only!["command"]!.GetValue<string>());
    }

    [Fact]
    public void Forever_keeps_every_command_however_old_or_many()
    {
        _history.Add(Entry("ancient", at: DateTimeOffset.UtcNow.AddYears(-20).ToUnixTimeMilliseconds()), redactSecrets: false);
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        _history.Import(Enumerable.Range(0, 6000).Select(i => new JsonObject { ["id"] = $"c{i}", ["command"] = $"cmd {i}", ["at"] = now - i }), "laptop");
        var all = JsonNode.Parse(_history.List(SettingValues.HistoryDays.Forever))!.AsArray();
        Assert.Equal(6001, all.Count);
        Assert.Equal("ancient", all[^1]!["command"]!.GetValue<string>());
    }

    [Fact]
    public void Closed_terminals_are_kept_by_age_alone_and_forever_keeps_them_all()
    {
        var closed = new HistoryStore(_vault);
        var old = DateTimeOffset.UtcNow.AddDays(-400).ToUnixTimeMilliseconds();
        closed.Add(JsonElement.Parse($$"""{"id":"old","closedAt":{{old}},"lines":["kept a long time"]}"""), redactSecrets: false);
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        for (var i = 0; i < 320; i++)
        {
            closed.Add(JsonElement.Parse($$"""{"id":"t{{i}}","closedAt":{{now - i}}}"""), redactSecrets: false);
        }

        using (var forever = closed.List(SettingValues.HistoryDays.Forever))
        {
            Assert.Equal(321, forever.RootElement.GetArrayLength()); // no cap on how many
        }
        using (var year = closed.List(365))
        {
            Assert.Equal(320, year.RootElement.GetArrayLength()); // the 400-day-old one is past it
        }
    }

    [Fact]
    public void A_batch_survives_restart_without_rewriting_the_base_or_replaying_deleted_entries()
    {
        _history.Add(Entry("first"), false);
        var path = Path.Combine(_vault.HistoryDirectory, CommandHistory.FileName);
        var original = File.ReadAllBytes(path);
        _history.Add(Entry("later"), false);
        Assert.Equal(original, File.ReadAllBytes(path));
        var tail = File.ReadAllBytes(path + ".pending");
        Assert.DoesNotContain("later", System.Text.Encoding.UTF8.GetString(tail));
        _history.Reset();
        Assert.Equal(2, _history.Read(entries => entries.Count));
        _history.RemoveWhere(e => e["command"]!.ToString() == "later", false);
        File.WriteAllBytes(path + ".pending", tail); // Interrupted between replacing the main file and deleting the tail.
        _history.Reset();
        Assert.Equal("first", _history.Read(entries => Assert.Single(entries)["command"]!.ToString()));
        _history.Add(Entry("new"), false);
        _history.Compact();
        Assert.False(File.Exists(path + ".pending"));
        _history.Reset();
        Assert.Equal(2, _history.Read(entries => entries.Count));
        _history.Add(Entry("last"), false);
        _history.Clear();
        _history.Reset();
        Assert.Equal("[]", _history.List(30));
        Assert.Equal(0, _history.Bytes);
    }

    [Fact]
    public void Closed_history_previews_leave_the_complete_entry_on_disk_until_reopened()
    {
        var closed = new HistoryStore(_vault);
        var lines = Enumerable.Range(1, 120).Select(i => $"line {i}").ToArray();
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        closed.Add(JsonElement.Parse($$"""{"id":"full","closedAt":{{now}},"lines":{{JsonSerializer.Serialize(lines)}}}"""), false);
        for (var i = 0; i < 2; i++)
        {
            using var preview = closed.List(30, preview: true);
            var entry = preview.RootElement[0];
            Assert.Equal(lines.Length, entry.GetProperty("outputCount").GetInt32());
            Assert.Equal(lines.TakeLast(22), entry.GetProperty("lines").EnumerateArray().Select(l => l.GetString()));
        }
        Assert.Equal(lines, closed.Output("full", 30));
        Assert.Null(closed.Output("../full", 30));
        closed.Delete("full");
        Assert.Null(closed.Output("full", 30));
        using var empty = closed.List(30, preview: true);
        Assert.Equal(0, empty.RootElement.GetArrayLength());
    }

    [Fact]
    public void Old_commands_expire()
    {
        _history.Add(Entry("old", at: DateTimeOffset.UtcNow.AddDays(-40).ToUnixTimeMilliseconds()), redactSecrets: false);
        _history.Add(Entry("new"), redactSecrets: false);
        Assert.Equal(["new"], JsonNode.Parse(_history.List(30))!.AsArray().Select(e => e!["command"]!.GetValue<string>()));
    }
}
