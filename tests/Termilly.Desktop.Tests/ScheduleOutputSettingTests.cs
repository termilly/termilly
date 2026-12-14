namespace Termilly.Desktop.Tests;

public sealed class ScheduleOutputSettingTests
{
    [Fact]
    public void A_schedule_row_shows_its_last_line_until_the_user_picks_otherwise()
    {
        Assert.Equal(SettingValues.ScheduleOutput.LastLine, new NotificationSettings().Normalize().ScheduleOutput);
    }

    [Fact]
    public void An_unknown_choice_becomes_the_default_and_a_known_one_stays()
    {
        Assert.Equal(SettingValues.ScheduleOutput.LastLine, new NotificationSettings { ScheduleOutput = "all" }.Normalize().ScheduleOutput);
        Assert.Equal(SettingValues.ScheduleOutput.LastLines, new NotificationSettings { ScheduleOutput = SettingValues.ScheduleOutput.LastLines }.Normalize().ScheduleOutput);
    }
}
