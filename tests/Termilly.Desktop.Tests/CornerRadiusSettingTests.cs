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
}
