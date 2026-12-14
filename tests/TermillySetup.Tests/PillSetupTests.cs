using System.Collections;
using System.Globalization;
using System.Linq;
using System.Resources;
using System.Windows.Media;
using Termilly.Setup.Engine;
using Termilly.Setup.Pages;
using Termilly.Shared;

namespace TermillySetup.Tests;

/// <summary>The one-button setup: the places the Done page links to, when Install stops at the checks, and its font.</summary>
public class PillSetupTests
{
    private static readonly string[] PlaceNames = ["Docs", "Discord", "LinkedIn", "Reddit", "Product Hunt"];
    private static readonly string[] PlaceUrls = [Product.DocsUrl, Product.DiscordUrl, Product.LinkedInUrl, Product.RedditUrl, Product.ProductHuntUrl];

    [Fact]
    public void Done_page_links_to_the_docs_then_the_social_menu_in_its_order()
    {
        Assert.Equal(PlaceNames, Places.All.Select(p => p.Name));
        Assert.Equal(PlaceUrls, Places.All.Select(p => p.Url));
    }

    [Fact]
    public void Every_place_icon_is_a_path_WPF_can_draw()
    {
        foreach (var place in Places.All)
        {
            var geometry = Geometry.Parse(place.Icon);
            Assert.False(geometry.Bounds.IsEmpty, place.Name);
            Assert.InRange(geometry.Bounds.Right, 1, place.IconSize + 1);
        }
    }

    [Theory]
    [InlineData(nameof(CheckState.Ok), false, false)]
    [InlineData(nameof(CheckState.WillInstall), false, false)]
    [InlineData(nameof(CheckState.Warning), false, true)]
    [InlineData(nameof(CheckState.Blocked), false, true)]
    [InlineData(nameof(CheckState.Ok), true, true)]
    public void Install_stops_at_the_checks_only_when_one_needs_the_user(string state, bool canCloseTermilly, bool stops)
    {
        var items = new[] { new CheckItem(CheckState.Ok, "Windows", "", "OK"), new CheckItem((CheckState)System.Enum.Parse(typeof(CheckState), state), "Check", "", "Tag", canCloseTermilly) };

        Assert.Equal(stops, Checks.NeedsTheUser(items));
    }

    [Theory]
    [InlineData("fonts/geist-regular.ttf")]
    [InlineData("fonts/geist-medium.ttf")]
    [InlineData("fonts/geist-semibold.ttf")]
    public void Setup_carries_Geist_inside_itself(string file)
    {
        var assembly = typeof(Places).Assembly;
        using var stream = assembly.GetManifestResourceStream(assembly.GetName().Name + ".g.resources");
        Assert.NotNull(stream);
        using var reader = new ResourceReader(stream);
        var names = reader.Cast<DictionaryEntry>().Select(e => ((string)e.Key).ToLower(CultureInfo.InvariantCulture));

        Assert.Contains(file, names);
    }
}
