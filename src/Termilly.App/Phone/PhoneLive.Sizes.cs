using System.Text.Json.Nodes;

namespace Termilly.Desktop.Phone;

/// <summary>Which phone's size a watched terminal takes, and who is told when another takes it or the PC takes it back.</summary>
internal sealed partial class PhoneLive
{
    private const string ColsField = "cols";
    private const string RowsField = "rows";
    /// <summary>The sizes a phone may ask for (a phone's screen, from tiny text on a tablet to big text on a phone).</summary>
    private const int MinCols = 20;
    private const int MaxCols = 400;
    private const int MinRows = 4;
    private const int MaxRows = 200;

    /// <summary>A terminal's size in characters.</summary>
    public sealed record GridSize(int Cols, int Rows);

    /// <summary>A phone watching a terminal: the size it asked for, which paired phone it is, and its address.</summary>
    public sealed record Viewer(GridSize Size, string Device, string Address);

    /// <summary>A terminal should take this phone's size, or (null) its own again: no phone watches it.</summary>
    public Action<string, Viewer?>? Sized { get; set; }

    /// <summary>Who has a terminal open now (the phones' and computers' names), whenever that changes.</summary>
    public Action<string, IReadOnlyList<string>>? Watchers { get; set; }

    /// <summary>A paired phone's or computer's name, by its device id: who has a terminal now.</summary>
    public Func<string, string?>? NameOf { get; set; }

    /// <summary>The released message's field with who has the terminal now (none: the PC took it back).</summary>
    public const string ByField = "by";

    /// <summary>Who has a terminal when the one that took it isn't paired by a name known here.</summary>
    private const string SomeoneElse = "Another phone or computer";

    /// <summary>
    /// The phone's size for the terminal it watches (from the size of its screen and its font); none (0) gives it up,
    /// still watching.
    /// </summary>
    private void Resize(Phone phone, JsonObject message)
    {
        if (phone.Watching is not { } pane || message[PaneField].AsText() != pane
            || message[ColsField].AsInt() is not { } cols || message[RowsField].AsInt() is not { } rows)
        {
            return;
        }
        if (cols <= 0 || rows <= 0)
        {
            Leave(phone);
            return;
        }
        var size = new GridSize(Math.Clamp(cols, MinCols, MaxCols), Math.Clamp(rows, MinRows, MaxRows));
        Release(pane, phone, NameOf?.Invoke(phone.Device) ?? SomeoneElse);
        phone.Size = size;
        Sized?.Invoke(pane, new Viewer(size, phone.Device, phone.Address));
    }

    /// <summary>
    /// A phone stops watching its terminal (another one, none, or it went away): the terminal takes the size of another
    /// phone still watching it, or its own again.
    /// </summary>
    private void Leave(Phone phone)
    {
        if (phone.Watching is not { } pane || phone.Size is null)
        {
            return;
        }
        phone.Size = null;
        var other = _phones.Values.FirstOrDefault(p => p != phone && p.Watching == pane && p.Size is not null);
        Sized?.Invoke(pane, other?.Size is { } size ? new Viewer(size, other.Device, other.Address) : null);
    }

    /// <summary>
    /// The PC takes a terminal back: the phones and computers that gave it their size are told, and it has its own size
    /// again (until one of them sends its size anew).
    /// </summary>
    public void TakeBack(string pane)
    {
        if (Release(pane, null, null))
        {
            Sized?.Invoke(pane, null);
        }
    }

    /// <summary>Says who has a terminal open now (<see cref="Watchers"/>).</summary>
    private void Tell(string? pane)
    {
        if (pane is null || Watchers is not { } watchers)
        {
            return;
        }
        watchers(pane, _phones.Values.Where(p => p.Watching == pane).Select(p => NameOf?.Invoke(p.Device) ?? SomeoneElse).Distinct().Order(StringComparer.CurrentCultureIgnoreCase).ToList());
    }

    /// <summary>
    /// The phones and computers (but <paramref name="keeper"/>) that gave a terminal their size give it up, told who has
    /// it now (<paramref name="by"/>; none: the PC). Whether there were any.
    /// </summary>
    private bool Release(string pane, Phone? keeper, string? by)
    {
        var holders = _phones.Where(p => p.Value != keeper && p.Value.Watching == pane && p.Value.Size is not null).ToList();
        var message = new JsonObject { [TypeField] = Kinds.Released, [PaneField] = pane, [ByField] = by }.ToJsonString();
        foreach (var (socket, phone) in holders)
        {
            phone.Size = null;
            _ = SendAsync(socket, message);
        }
        return holders.Count > 0;
    }
}
