using System.Windows;

namespace Termilly.Desktop.Tests;

public sealed class CornerRadiusSettingTests
{
    [Fact]
    public void Corners_start_as_drawn() =>
        Assert.Equal(SettingValues.CornerRadius.Default, new InterfaceSettings().Normalize().CornerRadius);

    [Theory]
    [InlineData(500, 200)]
    [InlineData(-20, 0)]
    [InlineData(0, 0)]
    [InlineData(140, 140)]
    public void The_corner_radius_is_kept_between_square_and_twice_as_round(int percent, int kept) =>
        Assert.Equal(kept, new InterfaceSettings { CornerRadius = percent }.Normalize().CornerRadius);

    [Theory]
    [InlineData(10, 100, 10)]
    [InlineData(10, 0, 0)]
    [InlineData(10, 150, 15)]
    [InlineData(6, 200, 12)]
    [InlineData(10, 900, 20)]
    public void A_corner_the_host_draws_is_scaled_by_the_setting(double drawn, int percent, double scaled) =>
        Assert.Equal(scaled, CornerSizes.Scaled(drawn, percent), precision: 6);

    [Theory]
    [InlineData(100, 1.5, 6)]
    [InlineData(0, 0, 0)]
    [InlineData(200, 3, 12)]
    public void The_update_screens_bar_and_button_follow_the_setting(int percent, double bar, double button)
    {
        var resources = new ResourceDictionary
        {
            [UpdateGateWindow.BarCorners] = new CornerRadius(1.5),
            [UpdateGateWindow.ButtonCorners] = new CornerRadius(6),
        };
        UpdateGateWindow.RoundCorners(resources, percent);
        Assert.Equal(new CornerRadius(bar), resources[UpdateGateWindow.BarCorners]);
        Assert.Equal(new CornerRadius(button), resources[UpdateGateWindow.ButtonCorners]);
    }
}
