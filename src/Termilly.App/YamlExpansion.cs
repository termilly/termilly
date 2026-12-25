using YamlDotNet.Core;
using YamlDotNet.Core.Events;

namespace Termilly.Desktop;

/// <summary>
/// How big a YAML file is once its aliases are followed, worked out without following them: each part is measured once,
/// and an alias counts as much as the part it points to. The time it takes grows with the file, not with what the file
/// stands for. One file each.
/// </summary>
internal sealed class YamlExpansion(IParser parser)
{
    /// <summary>What YamlStream allows for parts written inside each other; here aliases count too.</summary>
    private const int MaxDepth = 100;

    /// <summary>Keys, values and list items: a layout or snippets file has a few hundred.</summary>
    private const int MaxNodes = 40_000;

    /// <summary>
    /// Characters that aliases and tags add to the file's own, several times the largest repository file read. The
    /// file's own have no limit here: a layout's notes can be long.
    /// </summary>
    private const int MaxAddedText = 4_000_000;

    /// <summary>Lists and maps used as keys, and aliases of later parts: YamlStream compares each with all the others.</summary>
    private const int MaxCompared = 1_000;

    private const string TooMuch = "It holds too much, or a part of it contains itself.";
    private const string LaterKey = "A key can't point to a part that comes after it.";

    private readonly Part _file = new(Mark.Empty, Mark.Empty, 0);
    private readonly Stack<Part> _open = new();
    /// <summary>The latest part with each name, in the document being read.</summary>
    private readonly Dictionary<AnchorName, Part> _anchors = [];
    private readonly List<LaterAlias> _later = [];
    private int _nodes;
    private int _compared;
    private long _ownText;
    private long _tagText;

    /// <exception cref="YamlException">It's too big or too deep with its aliases followed, or a part contains itself.</exception>
    public void Check()
    {
        _open.Push(_file);
        while (Next())
        {
            Read(parser.Current!);
        }
        Measure(_file, 0);
    }

    /// <summary>
    /// The next event; false at the end, and where the file isn't valid. That's for YamlStream to say, since it may find
    /// something else wrong before it. What it reads until then is still measured.
    /// </summary>
    private bool Next()
    {
        try
        {
            return parser.MoveNext();
        }
        catch (YamlException)
        {
            return false;
        }
    }

    private void Read(ParsingEvent e)
    {
        switch (e)
        {
            case DocumentStart:
                _anchors.Clear();
                _later.Clear();
                break;
            case DocumentEnd:
                ResolveLater();
                break;
            case Scalar scalar:
                Add(NewPart(scalar, scalar.Value.Length));
                break;
            case SequenceStart or MappingStart:
                var part = NewPart((NodeEvent)e, 0);
                part.IsMap = e is MappingStart;
                part.IsCollection = true;
                part.IsKey = _open.Peek().KeyIsNext;
                Add(part);
                _open.Push(part);
                break;
            case SequenceEnd or MappingEnd:
                _open.Pop();
                break;
            case AnchorAlias alias:
                Follow(alias);
                break;
        }
    }

    /// <summary>A part as it's written. Its name and tag count as text: they are hashed and compared with it.</summary>
    private Part NewPart(NodeEvent e, int length)
    {
        var own = (long)length + (e.Anchor.IsEmpty ? 0 : e.Anchor.Value.Length);
        var tag = e.Tag.IsEmpty ? 0 : e.Tag.Value.Length;
        _ownText += own;
        _tagText += tag;
        // A tag isn't the file's own text: a handle (%TAG) makes a few characters a long one, each time it's used.
        // Checked as they come, since reading on makes the next one.
        if (_tagText > MaxAddedText)
        {
            throw new YamlException(e.Start, e.End, TooMuch);
        }
        var part = new Part(e.Start, e.End, own + tag);
        if (!e.Anchor.IsEmpty)
        {
            // From its start, as YamlStream does: an alias inside the part means the part itself.
            _anchors[e.Anchor] = part;
        }
        return part;
    }

    /// <summary>Puts a part in the one being read.</summary>
    private void Add(Part part)
    {
        var parent = _open.Peek();
        if (_open.Count > MaxDepth || ++_nodes > MaxNodes || (part.IsCollection && parent.KeyIsNext && ++_compared > MaxCompared))
        {
            throw new YamlException(part.Start, part.End, TooMuch);
        }
        if (part.HasLater)
        {
            // Refused here when it's inside a key: YamlStream may compare the key before it looks for the later part.
            if ((part.IsCollection && parent.KeyIsNext) || _open.Any(p => p.IsKey))
            {
                throw new YamlException(part.Start, part.End, LaterKey);
            }
            foreach (var around in _open)
            {
                around.HasLater = true;
            }
        }
        parent.Children.Add(part);
    }

    private void Follow(AnchorAlias alias)
    {
        if (_anchors.TryGetValue(alias.Value, out var target))
        {
            Add(target);
            return;
        }
        // Not allowed in YAML, but YamlStream looks for it once the document is read.
        var parent = _open.Peek();
        _later.Add(new LaterAlias(parent, parent.Children.Count, alias, IsKey: parent.KeyIsNext));
        Add(new Part(alias.Start, alias.End, 0) { HasLater = true });
    }

    /// <summary>Points the aliases that came before their part to it. One without a part is for YamlStream to refuse.</summary>
    private void ResolveLater()
    {
        foreach (var (parent, index, alias, isKey) in _later)
        {
            if (!_anchors.TryGetValue(alias.Value, out var target))
            {
                continue;
            }
            if (isKey)
            {
                // YamlStream compares such a key with itself without end.
                throw new YamlException(alias.Start, alias.End, LaterKey);
            }
            if (++_compared > MaxCompared)
            {
                throw new YamlException(alias.Start, alias.End, TooMuch);
            }
            parent.Children[index] = target;
        }
    }

    /// <summary>
    /// Adds up what's in a part, once however often it's used. It stops at the first limit passed, so no sum gets
    /// further than twice a limit, and the calls no deeper than the depth allowed.
    /// </summary>
    private void Measure(Part part, int depth)
    {
        if (part.IsMeasured)
        {
            return;
        }
        if (part.IsBeingMeasured || depth > MaxDepth)
        {
            throw new YamlException(part.Start, part.End, TooMuch);
        }
        part.IsBeingMeasured = true;
        foreach (var child in part.Children)
        {
            Measure(child, depth + 1);
            part.Nodes += child.Nodes;
            part.Text += child.Text;
            part.Height = Math.Max(part.Height, child.Height + 1);
            if (part.Nodes > MaxNodes || part.Text - _ownText > MaxAddedText || part.Height > MaxDepth)
            {
                throw new YamlException(child.Start, child.End, TooMuch);
            }
        }
        part.IsMeasured = true;
    }

    /// <summary>An alias of a part that comes after it: where it stands, and whether it's a key itself.</summary>
    private sealed record LaterAlias(Part Parent, int Index, AnchorAlias Alias, bool IsKey);

    /// <summary>A text, list or map in the file; what aliases point to is shared, not copied.</summary>
    private sealed class Part(Mark start, Mark end, long text)
    {
        public Mark Start { get; } = start;
        public Mark End { get; } = end;
        /// <summary>A map's keys and values, in turns.</summary>
        public List<Part> Children { get; } = [];
        public bool IsMap { get; set; }
        public bool IsCollection { get; set; }
        public bool IsKey { get; set; }
        /// <summary>There's an alias of a later part in it, or it is one.</summary>
        public bool HasLater { get; set; }
        public bool KeyIsNext => IsMap && Children.Count % 2 == 0;

        // With everything in it, once measured.
        public long Nodes { get; set; } = 1;
        public long Text { get; set; } = text;
        public int Height { get; set; }
        public bool IsBeingMeasured { get; set; }
        public bool IsMeasured { get; set; }
    }
}
