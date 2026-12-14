using System.IO;
using System.Text.Json.Nodes;

namespace Termilly.Desktop.Tests;

/// <summary>
/// A new installation starts without workspace colour dots and tree lines; settings saved before keep them, a file
/// from before the two settings existed too (it has no value for them, and they were on then).
/// </summary>
public sealed class DefaultWorkspaceLookTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "termilly-tests", Guid.NewGuid().ToString("N"));

    public DefaultWorkspaceLookTests() => Directory.CreateDirectory(_dir);

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private string SettingsPath => Path.Combine(_dir, "settings.json");

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_new_installation_starts_without_colour_dots_and_tree_lines(bool mac)
    {
        var settings = SettingsFile.DefaultsFor(mac);
        Assert.Equal((false, false), (settings.Interface.WorkspaceDots, settings.Interface.TreeLines));
    }

    [Fact]
    public void A_first_start_has_no_file_and_starts_without_them()
    {
        var settings = SettingsFile.Load(SettingsPath);
        Assert.Equal((false, false), (settings.Interface.WorkspaceDots, settings.Interface.TreeLines));
    }

    [Fact]
    public void A_new_installation_highlights_the_full_row_and_a_file_from_before_the_setting_the_terminal()
    {
        Assert.Equal(SettingValues.SidebarMark.Row, SettingsFile.Load(SettingsPath).Interface.SidebarMark);

        File.WriteAllText(SettingsPath, """{ "version": 2, "interface": { "layout": "normal" } }""");
        Assert.Equal(SettingValues.SidebarMark.Terminal, SettingsFile.Load(SettingsPath).Interface.SidebarMark);
    }

    [Fact]
    public void A_new_installation_opens_agents_in_Custom_with_small_terminals_and_an_older_file_keeps_Detailed_and_Margin()
    {
        var fresh = SettingsFile.Load(SettingsPath).Agents;
        Assert.Equal((SettingValues.AgentView.Custom, SettingValues.AgentStyle.Terminals), (fresh.OpenIn, fresh.ViewStyle));

        File.WriteAllText(SettingsPath, """{ "version": 2, "interface": { "layout": "normal" } }""");
        var older = SettingsFile.Load(SettingsPath).Agents;
        Assert.Equal((SettingValues.AgentView.Detailed, SettingValues.AgentStyle.Margin), (older.OpenIn, older.ViewStyle));
    }

    [Fact]
    public void A_file_from_before_the_Custom_view_gets_every_kind_of_line_and_only_a_failed_commands_output()
    {
        File.WriteAllText(SettingsPath, """{ "version": 2, "interface": { "layout": "normal" } }""");
        var custom = SettingsFile.Load(SettingsPath).Agents.CustomView;
        Assert.Equal(new ViewPicks(), custom.All);
        Assert.Equal(SettingValues.ViewUnder.Failed, custom.All.Under);
        Assert.Empty(custom.Agents!);
    }

    [Fact]
    public void Agents_that_opened_in_Tools_open_in_Custom_which_shows_the_same()
    {
        File.WriteAllText(SettingsPath, """{ "version": 2, "agents": { "openIn": "compact" } }""");
        var agents = SettingsFile.Load(SettingsPath).Agents;
        Assert.Equal((SettingValues.AgentView.Custom, new ViewPicks()), (agents.OpenIn, agents.CustomView.All));
    }

    [Fact]
    public void Agents_that_opened_in_Messages_open_in_Custom_without_steps_unless_Custom_was_set()
    {
        File.WriteAllText(SettingsPath, """{ "version": 2, "agents": { "openIn": "messages" } }""");
        var agents = SettingsFile.Load(SettingsPath).Agents;
        Assert.Equal((SettingValues.AgentView.Custom, ViewPicks.WithoutSteps), (agents.OpenIn, agents.CustomView.All));

        File.WriteAllText(SettingsPath, """{ "version": 2, "agents": { "openIn": "messages", "customView": { "all": { "thinking": false } } } }""");
        Assert.Equal(new ViewPicks { Thinking = false }, SettingsFile.Load(SettingsPath).Agents.CustomView.All);
    }

    [Fact]
    public void An_agent_set_apart_keeps_its_own_picks_and_one_Termilly_doesnt_know_is_dropped()
    {
        File.WriteAllText(SettingsPath, """{ "version": 2, "agents": { "customView": { "agents": { "codex": { "read": false, "under": "everything?" }, "robot": {} } } } }""");
        var custom = SettingsFile.Load(SettingsPath).Agents.CustomView;
        Assert.Equal(new ViewPicks { Read = false }, Assert.Single(custom.Agents!).Value);
        Assert.Equal("codex", custom.Agents!.Keys.Single());
    }

    [Fact]
    public void A_working_agent_shows_by_the_dot_on_a_new_installation_and_in_an_older_file()
    {
        Assert.Equal(SettingValues.AgentWorking.Dot, SettingsFile.Load(SettingsPath).Agents.Working);

        File.WriteAllText(SettingsPath, """{ "version": 2, "agents": { "openIn": "compact" } }""");
        Assert.Equal(SettingValues.AgentWorking.Dot, SettingsFile.Load(SettingsPath).Agents.Working);

        File.WriteAllText(SettingsPath, """{ "version": 2, "agents": { "working": "spin" } }""");
        Assert.Equal(SettingValues.AgentWorking.Dot, SettingsFile.Load(SettingsPath).Agents.Working);
    }

    [Fact]
    public void Saved_settings_keep_them_on()
    {
        SettingsFile.Save(new AppSettings { Interface = new() { WorkspaceDots = true, TreeLines = true } }, SettingsPath);
        var settings = SettingsFile.Load(SettingsPath);
        Assert.Equal((true, true), (settings.Interface.WorkspaceDots, settings.Interface.TreeLines));
    }

    [Fact]
    public void A_file_from_before_the_settings_keeps_them_on()
    {
        var file = JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(new AppSettings(), AppSettings.Json))!.AsObject();
        var group = file[AppSettings.GroupName(nameof(AppSettings.Interface))]!.AsObject();
        group.Remove(AppSettings.GroupName(nameof(InterfaceSettings.WorkspaceDots)));
        group.Remove(AppSettings.GroupName(nameof(InterfaceSettings.TreeLines)));
        File.WriteAllText(SettingsPath, file.ToJsonString());

        var settings = SettingsFile.Load(SettingsPath);
        Assert.Equal((true, true), (settings.Interface.WorkspaceDots, settings.Interface.TreeLines));
    }
}
