using System;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Media;
using System.Windows.Shapes;
using Termilly.Setup.Engine;

namespace Termilly.Setup.Pages;

/// <summary>Installed: where to find Termilly, and round links to the docs and Termilly's social places.</summary>
public partial class DonePage : UserControl
{
    /// <summary>The icons' size on screen: 16 px, as in the app's menu.</summary>
    private const double IconSize = 16;
    private const double OutlineStroke = 1;
    private const string PlaceStyle = "PlaceButton";

    internal DonePage(SetupOptions options, Action<string> openLink)
    {
        InitializeComponent();
        Where.Text = options.StartMenu ? "Find it in the Start menu." : options.InstallDir;
        foreach (var place in Places.All)
        {
            PlaceRow.Children.Add(PlaceButton(place, openLink));
        }
    }

    private Button PlaceButton(Place place, Action<string> openLink)
    {
        var button = new Button { Style = (Style)FindResource(PlaceStyle), ToolTip = place.Name, Content = Icon(place) };
        AutomationProperties.SetName(button, place.Name);
        button.Click += (_, _) => openLink(place.Url);
        return button;
    }

    /// <summary>The place's icon in the button's colour: drawn in its own square, scaled to 16 px.</summary>
    private static Path Icon(Place place)
    {
        var scale = IconSize / place.IconSize;
        var icon = new Path
        {
            Data = Geometry.Parse(place.Icon), Width = place.IconSize, Height = place.IconSize, Stretch = Stretch.None,
            LayoutTransform = new ScaleTransform(scale, scale),
        };
        var colour = new Binding(nameof(Button.Foreground)) { RelativeSource = new RelativeSource(RelativeSourceMode.FindAncestor, typeof(Button), 1) };
        if (place.Outline)
        {
            icon.SetBinding(Shape.StrokeProperty, colour);
            icon.StrokeThickness = OutlineStroke;
            icon.StrokeStartLineCap = icon.StrokeEndLineCap = PenLineCap.Round;
            icon.StrokeLineJoin = PenLineJoin.Round;
        }
        else
        {
            icon.SetBinding(Shape.FillProperty, colour);
        }
        return icon;
    }
}
