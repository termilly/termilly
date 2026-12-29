using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Termilly.Desktop.Tests;

/// <summary>settings.json from before groups (version 1) moved into its groups, from real files (Settings\v1-*.json).</summary>
public sealed class SettingsMigrationTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public SettingsMigrationTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static string Fixture(string name) => Path.Combine(AppContext.BaseDirectory, "Settings", name);

    private string Copy(string name)
    {
        var path = Path.Combine(_dir, "settings.json");
        File.Copy(Fixture(name), path, overwrite: true);
        return path;
    }

    private static string Json(AppSettings settings) => JsonSerializer.Serialize(settings, AppSettings.Json);

    [Fact]
    public void The_default_version_1_file_becomes_the_default_settings()
    {
        var settings = SettingsFile.Load(Copy("v1-default.json"));

        // With the fonts it saved: the system's for the app, 14px terminals (new installations start otherwise).
        var defaults = new AppSettings().Normalize();
        var then = defaults with
        {
            Interface = defaults.Interface with { Font = null },
            Terminal = defaults.Terminal with { FontSize = 14 },
        };
        Assert.Equal(Json(then), Json(settings));
    }

    [Fact]
    public void Every_setting_of_version_1_has_a_place_in_a_group_unless_its_feature_is_gone()
    {
        var v1 = (JsonObject)JsonNode.Parse(File.ReadAllText(Fixture("v1-default.json")))!;
        var moved = SettingsMigration.ToVersion2(v1);

        // The AI assistant's settings (aiProvider…), phone check-in's (checkinPort…) and the drop-down window's
        // (quakeChord…) are left behind: all three were removed after 1.1.0. So is the change preview's "Opens on"
        // (changeView): the File Explorer shows files as they are. And session logs (log…) and recordings (record…), removed
        // with Rewind after 1.10.
        string[] gone = ["ai", "checkin", "quake", "changeView", "log", "record"];
        var retired = v1.Count(s => gone.Any(prefix => s.Key.StartsWith(prefix, StringComparison.Ordinal)));
        var count = moved.Where(g => g.Value is JsonObject).Sum(g => ((JsonObject)g.Value!).Count);
        Assert.Equal(v1.Count - retired, count);
    }

    [Fact]
    public void A_customised_file_keeps_every_value_in_its_group()
    {
        var s = SettingsFile.Load(Copy("v1-custom.json"));

        Assert.Equal(("Cascadia Mono", 16.0, "block", false, 1.4, 20000), (s.Terminal.FontFamily, s.Terminal.FontSize, s.Terminal.CursorStyle, s.Terminal.CursorBlink, s.Terminal.LineHeight, s.Terminal.Scrollback));
        Assert.Equal(("cleartype", false, false, "acme.solarized/dark", false), (s.Terminal.TextSmoothing, s.Terminal.InlineImages, s.Terminal.ProgramClipboard, s.Terminal.Colors, s.Terminal.Ports));
        Assert.Equal(("nord", "Segoe UI Variable", false, false, false, false), (s.Interface.Theme, s.Interface.Font, s.Interface.ShowActivity, s.Interface.ConfirmCloseWorkspace, s.Interface.GitStatus, s.Interface.CheckForUpdates));
        Assert.Equal(["acme.solarized"], s.Interface.DisabledPlugins!);
        Assert.Equal(("pwsh", "API", "Use the VPN first", false, false), (s.Shells.DefaultProfile, s.Shells.Profiles![0].Name, s.Shells.Notes!["pwsh"], s.Shells.Integration, s.Shells.DynamicSources));
        Assert.Equal(("COM5", "n1"), (s.Shells.SerialPorts![0].Port, s.Shells.NetworkConsoles![0].Id));
        Assert.Equal(("Deploy", "notify"), (s.Commands.Snippets![0].Name, s.Commands.Triggers![0].Action));
        Assert.Equal((false, false, false, true), (s.Notifications.NeedsInput, s.Notifications.Error, s.Notifications.Done, s.Notifications.JumpHotkey));
        Assert.Equal(("layout", 90, 5000, false, true, true, true), (s.Session.Restore, s.Session.HistoryDays, s.Session.HiddenScrollback, s.Session.SaveOutput, s.Session.RedactSecrets, s.Session.BackgroundShells, s.Session.BackgroundAtSignIn));
        Assert.Equal(("prod", "never", true, false, "ssh-db"), (s.Safety.Environments![0].Id, s.Safety.ProdPaste, s.Safety.ProdTint, s.Safety.PasteWarning, s.Safety.PasteWarningOff![0]));
        Assert.Equal((false, false, "main", "db", "pg"), (s.Ssh.KeepAlive, s.Ssh.Reconnect, s.Ssh.Attach!["ssh-db"], s.Ssh.Connections![0].Name, s.Ssh.Forwards![0].Name));
        Assert.Equal((false, 4, false, true, "off", "tokens", false, false), (s.Agents.Integration, s.Agents.Limit, s.Agents.ReadDefault, s.Agents.ApiAllowInput, s.Agents.Line, s.Agents.CostDisplay, s.Agents.ClaudeUsage, s.Agents.ClaudeLimits));
        Assert.Equal((false, "float", false, false, false, "git", "last", "session"), (s.Changes.Enabled, s.Changes.Placement, s.Changes.Links, s.Changes.Button, s.Changes.Shortcut, s.Changes.Source, s.Changes.Compare, s.Changes.Keep));
        Assert.Equal((25, false, true, 8192, "sideBySide", "follow", "diff", false), (s.Changes.Context, s.Changes.Highlight, s.Changes.Wrap, s.Changes.MaxFileKb, s.Changes.Layout, s.Changes.Follow, s.Changes.NewFile, s.Changes.ShellFiles));
        Assert.Equal("installed", s.Remote.Setup!["ssh-db"]);
        Assert.Equal((true, "ssh-db", 1760700000000L, "#2E3440", true, "1.2.0"), (s.UiState.TourSeen, s.UiState.RemotePinned![0], s.UiState.RemoteRecent!["ssh-db"], s.UiState.WindowColors!.Background, s.UiState.StopAgentConfirmed, s.UiState.SkippedVersion));
        Assert.Equal((1.25, "staging"), (s.Data.CostLedger!["2026-10-17"].Total, s.Data.SnippetValues!["s1"]["env"]));
    }

    [Fact]
    public void Unknown_settings_are_left_behind_and_odd_values_become_defaults()
    {
        var path = Copy("v1-unknown.json");
        var s = SettingsFile.Load(path);

        Assert.Equal((TerminalSettings.MaxFontSize, "bar", 30), (s.Terminal.FontSize, s.Terminal.CursorStyle, s.Session.HistoryDays));
        Assert.Equal("path", s.Changes.Source);
        Assert.Null(s.UiState.WindowColors);
        var written = File.ReadAllText(path);
        Assert.DoesNotContain("oldSettingNobodyRemembers", written);
        Assert.DoesNotContain("experimentalThing", written);
        Assert.DoesNotContain("aiProvider", written);
        Assert.DoesNotContain("checkin", written);
        Assert.DoesNotContain("quake", written);
    }

    [Fact]
    public void The_retired_AI_assistant_is_dropped_and_its_key_found_only_when_it_was_Anthropic()
    {
        var path = Path.Combine(_dir, "settings.json");
        File.WriteAllText(path, """{ "version": 2, "ai": { "provider": "anthropic", "model": "x" }, "changes": { "source": "git" } }""");

        Assert.True(SettingsFile.NamesAnthropicAssistant(path));
        var s = SettingsFile.Load(path);
        Assert.Equal("git", s.Changes.Source);
        SettingsFile.Save(s, path);
        Assert.Null(JsonNode.Parse(File.ReadAllText(path))!["ai"]);
        Assert.False(SettingsFile.NamesAnthropicAssistant(path));

        File.WriteAllText(path, """{ "version": 2, "ai": { "provider": "local" } }""");
        Assert.False(SettingsFile.NamesAnthropicAssistant(path));
        Assert.False(SettingsFile.NamesAnthropicAssistant(Path.Combine(_dir, "missing.json")));
    }

    [Fact]
    public void A_file_with_the_removed_logs_and_recordings_still_loads()
    {
        var path = Path.Combine(_dir, "settings.json");
        File.WriteAllText(path, """
            { "version": 2, "terminal": { "fontSize": 15 },
              "logging": { "folder": "D:\\logs", "format": "raw", "tags": ["prod"] },
              "recording": { "folder": "D:\\casts", "maxMb": 250 } }
            """);

        Assert.Equal(15, SettingsFile.Load(path).Terminal.FontSize);
    }

    [Fact]
    public void The_file_is_written_grouped_and_the_original_kept_once()
    {
        var path = Copy("v1-custom.json");

        SettingsFile.Load(path);
        var written = (JsonObject)JsonNode.Parse(File.ReadAllText(path))!;
        Assert.Equal(AppSettings.CurrentVersion, written["version"]!.GetValue<int>());
        Assert.Equal("Cascadia Mono", written["terminal"]!["fontFamily"]!.GetValue<string>());
        var copy = Path.Combine(_dir, "settings.v1.json");
        Assert.Equal(File.ReadAllText(Fixture("v1-custom.json")), File.ReadAllText(copy));

        // Read again: already grouped, so nothing moves and the copy stays the original.
        Assert.Equal("Cascadia Mono", SettingsFile.Load(path).Terminal.FontFamily);
        Assert.Equal(File.ReadAllText(Fixture("v1-custom.json")), File.ReadAllText(copy));
    }

    [Fact]
    public void The_page_knows_the_same_groups()
    {
        var store = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "wwwroot", "js", "store.js"));
        var list = store[store.IndexOf("GROUPS = Object.freeze({", StringComparison.Ordinal)..];
        var page = System.Text.RegularExpressions.Regex.Matches(list[..list.IndexOf('}')], "'(\\w+)'").Select(m => m.Groups[1].Value);

        var host = typeof(AppSettings).GetProperties().Where(p => p.PropertyType.IsClass && p.PropertyType != typeof(string))
            .Select(p => AppSettings.GroupName(p.Name));
        Assert.Equal(host.Order(StringComparer.Ordinal), page.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void A_group_from_the_page_replaces_that_group_and_is_checked()
    {
        var before = new AppSettings { Notifications = new() { JumpHotkey = true } };
        var values = JsonElement.Parse("""{ "source": "git", "context": 7 }""");

        var after = before.WithGroup("changes", values);

        Assert.Equal(("git", SettingValues.ChangeContext.Default), (after.Changes.Source, after.Changes.Context));
        Assert.True(after.Notifications.JumpHotkey);
        Assert.Same(before, before.WithGroup("nothing", values));
    }

    [Fact]
    public void The_old_this_workspace_activity_line_shows_everywhere()
    {
        var values = JsonElement.Parse("""{ "line": "focused" }""");

        Assert.Equal(SettingValues.AgentLine.On, new AppSettings().WithGroup("agents", values).Agents.Line);
    }

    [Theory]
    [InlineData("steps", "steps")]
    [InlineData("command", "command")]
    [InlineData("diagram", "command")]
    public void The_permission_dialog_shows_a_command_as_written_unless_steps_is_picked(string saved, string expected)
    {
        var values = JsonElement.Parse($$"""{ "askView": "{{saved}}" }""");

        Assert.Equal(expected, new AppSettings().WithGroup("agents", values).Agents.AskView);
        Assert.Equal(SettingValues.AskView.Command, new AppSettings().Agents.AskView);
    }

    [Theory]
    [InlineData("below", "below")]
    [InlineData("beside", "beside")]
    [InlineData("above", "beside")]
    public void A_task_shows_beside_its_terminal_unless_below_is_picked(string saved, string expected)
    {
        var values = JsonElement.Parse($$"""{ "taskView": "{{saved}}" }""");

        Assert.Equal(expected, new AppSettings().WithGroup("agents", values).Agents.TaskView);
        Assert.Equal(SettingValues.TaskView.Beside, new AppSettings().Agents.TaskView);
    }

    [Theory]
    [InlineData("""{ }""", SettingValues.TabMark.Line)]
    [InlineData("""{ "tabMark": "joined" }""", SettingValues.TabMark.Joined)]
    [InlineData("""{ "tabMark": "thick" }""", SettingValues.TabMark.Line)]
    public void The_shown_tab_is_marked_by_a_line_unless_another_mark_is_picked(string saved, string mark)
    {
        Assert.Equal(mark, new AppSettings().WithGroup("interface", JsonElement.Parse(saved)).Interface.TabMark);
    }

    [Theory]
    [InlineData("""{ }""", SettingValues.WorkspaceMark.Soft)]
    [InlineData("""{ "workspaceMark": "name" }""", SettingValues.WorkspaceMark.Name)]
    [InlineData("""{ "workspaceMark": "own" }""", SettingValues.WorkspaceMark.Soft)]
    [InlineData("""{ "workspaceMark": "normal" }""", SettingValues.WorkspaceMark.Normal)]
    [InlineData("""{ "workspaceMark": "loud" }""", SettingValues.WorkspaceMark.Soft)]
    public void The_open_workspace_has_the_softer_mark_unless_another_is_picked(string saved, string mark)
    {
        Assert.Equal(mark, new AppSettings().WithGroup("interface", JsonElement.Parse(saved)).Interface.WorkspaceMark);
    }

    [Theory]
    [InlineData("""{ }""", SettingValues.SidebarPulls.Row)]
    [InlineData("""{ "sidebarPulls": "line" }""", SettingValues.SidebarPulls.Line)]
    [InlineData("""{ "sidebarPulls": "loud" }""", SettingValues.SidebarPulls.Row)]
    public void Pull_requests_show_on_the_row_unless_another_place_is_picked(string saved, string place)
    {
        Assert.Equal(place, new AppSettings().WithGroup("interface", JsonElement.Parse(saved)).Interface.SidebarPulls);
    }

    [Theory]
    [InlineData("""{ }""", SettingValues.SidebarMark.Terminal)]
    [InlineData("""{ "sidebarMark": "block" }""", SettingValues.SidebarMark.Block)]
    [InlineData("""{ "sidebarMark": "loud" }""", SettingValues.SidebarMark.Terminal)]
    public void The_sidebar_marks_the_terminal_unless_another_highlight_is_picked(string saved, string mark)
    {
        Assert.Equal(mark, new AppSettings().WithGroup("interface", JsonElement.Parse(saved)).Interface.SidebarMark);
    }

    [Theory]
    [InlineData("""{ }""", SettingValues.PageColor.Window)]
    [InlineData("""{ "pageColor": "lines" }""", SettingValues.PageColor.Lines)]
    [InlineData("""{ "pageColor": "loud" }""", SettingValues.PageColor.Window)]
    public void A_page_with_no_terminals_has_the_windows_colour_unless_the_lines_is_picked(string saved, string colour)
    {
        Assert.Equal(colour, new AppSettings().WithGroup("interface", JsonElement.Parse(saved)).Interface.PageColor);
    }

    [Theory]
    [InlineData("""{ }""", SettingValues.Scrollbars.Standard)]
    [InlineData("""{ "scrollbars": "minimal" }""", SettingValues.Scrollbars.Minimal)]
    [InlineData("""{ "scrollbars": "loud" }""", SettingValues.Scrollbars.Standard)]
    public void Scrollbars_are_standard_unless_minimal_is_picked(string saved, string look)
    {
        Assert.Equal(look, new AppSettings().WithGroup("interface", JsonElement.Parse(saved)).Interface.Scrollbars);
    }

    [Theory]
    [InlineData("""{ }""", SettingValues.FileIcons.Line)]
    [InlineData("""{ "fileIcons": "quiet" }""", SettingValues.FileIcons.Quiet)]
    [InlineData("""{ "fileIcons": "loud" }""", SettingValues.FileIcons.Line)]
    public void File_icons_are_in_colour_unless_quiet_is_picked(string saved, string look)
    {
        Assert.Equal(look, new AppSettings().WithGroup("interface", JsonElement.Parse(saved)).Interface.FileIcons);
    }


    [Theory]
    [InlineData("""{ }""", SettingValues.NewTerminals.Split)]
    [InlineData("""{ "newTerminals": "tab" }""", SettingValues.NewTerminals.Tab)]
    [InlineData("""{ "newTerminals": "window" }""", SettingValues.NewTerminals.Split)]
    public void New_terminals_open_beside_the_one_in_use_unless_set_to_tabs(string saved, string opens)
    {
        Assert.Equal(opens, new AppSettings().WithGroup("terminal", JsonElement.Parse(saved)).Terminal.NewTerminals);
    }
}
