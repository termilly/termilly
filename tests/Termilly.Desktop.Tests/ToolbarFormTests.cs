namespace Termilly.Desktop.Tests;

/// <summary>What Termilly's logo opens the toolbar as: a form picked is kept, an unknown one is today's bar.</summary>
public sealed class ToolbarFormTests
{
    [Fact]
    public void Every_form_is_kept() =>
        Assert.All(SettingValues.ToolbarForm.All, form =>
            Assert.Equal(form, new InterfaceSettings { ToolbarForm = form }.Normalize().ToolbarForm));

    [Theory]
    [InlineData("elsewhere")]
    [InlineData("")]
    public void An_unknown_form_is_the_bar(string form) =>
        Assert.Equal(SettingValues.ToolbarForm.Bar, new InterfaceSettings { ToolbarForm = form }.Normalize().ToolbarForm);

    [Fact]
    public void It_starts_as_the_bar() => Assert.Equal(SettingValues.ToolbarForm.Bar, new InterfaceSettings().ToolbarForm);
}
