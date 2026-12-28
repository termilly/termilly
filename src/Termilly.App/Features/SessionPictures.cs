using System.Text;
using System.Text.Json.Nodes;
using Termilly.Shared;

namespace Termilly.Desktop.Features;

/// <summary>A picture sent with a prompt, as the agent's session file holds it: its media type, and its bytes in base64.</summary>
internal sealed record SessionPicture(string MediaType, string Data)
{
    private const string DataUrl = "data:";
    private const string Base64Mark = ";base64,";

    /// <summary>A picture of a kind the page can show; null for anything else.</summary>
    public static SessionPicture? Of(string? mediaType, string? data) =>
        mediaType is not null && !string.IsNullOrEmpty(data) && BackgroundPictures.Types.Values.Contains(mediaType) ? new(mediaType, data) : null;

    /// <summary>The picture of a data: URL.</summary>
    public static SessionPicture? OfUrl(string? url)
    {
        if (url?.StartsWith(DataUrl, StringComparison.Ordinal) != true || url.IndexOf(Base64Mark, StringComparison.Ordinal) is not (> 0 and var mark))
        {
            return null;
        }
        return Of(url[DataUrl.Length..mark], url[(mark + Base64Mark.Length)..]);
    }
}

/// <summary>
/// Looks through a session file, line by line, for the pictures of one prompt. The Chat view's lines only say how many a
/// prompt has (<see cref="Messaging.CompactLine.Pictures"/>): they're big, and most are never looked at.
/// </summary>
internal interface IPictureSearch
{
    /// <summary>The next line of the file.</summary>
    void Read(ReadOnlySpan<byte> line);

    /// <summary>The prompt's pictures, in its order (null for one that can't be shown); null until its line was read.</summary>
    IReadOnlyList<SessionPicture?>? Found { get; }
}

/// <summary>What the searches share.</summary>
internal static class PictureLines
{
    public const string Type = "type";
    public const string Content = "content";
    public const string Image = "image";

    /// <summary>A content array's blocks of these types.</summary>
    public static IEnumerable<JsonObject> Blocks(JsonNode? content, params string[] types) =>
        (content as JsonArray)?.OfType<JsonObject>().Where(b => types.Contains(b[Type].AsText())) ?? [];

    /// <summary>How many pictures a line shows; null for none, so it isn't sent.</summary>
    public static int? Count(IEnumerable<JsonNode> pictures) => pictures.Count() is > 0 and var count ? count : null;
}

/// <summary>Claude Code writes a prompt's pictures into the prompt's own line.</summary>
internal sealed class ClaudePictures(string key) : IPictureSearch
{
    private const string Source = "source";
    private readonly byte[] _key = Encoding.UTF8.GetBytes(key);

    public IReadOnlyList<SessionPicture?>? Found { get; private set; }

    public static IEnumerable<JsonObject> In(JsonNode? content) => PictureLines.Blocks(content, PictureLines.Image);

    public void Read(ReadOnlySpan<byte> line)
    {
        // Most lines are passed over unparsed.
        if (Found is null && line.IndexOf(_key) >= 0 && CompactJson.Parse(line) is { } root && root["uuid"].AsText() == key)
        {
            Found = In(root["message"]?[PictureLines.Content]).Select(b => SessionPicture.Of(b[Source]?["media_type"].AsText(), b[Source]?["data"].AsText())).ToList();
        }
    }
}

/// <summary>
/// Codex names a prompt's pictures by their files, which go with the computer's other temporary files, and writes the
/// pictures themselves into the message to its model, just before.
/// </summary>
internal sealed class CodexPictures(string key) : IPictureSearch
{
    private const string LocalImage = "local_image";
    private const string InputImage = "input_image";
    private const string ImageUrl = "image_url";
    private const string Payload = "payload";
    private const string Item = "item";
    private const string ItemId = "id";
    private static readonly byte[] SentMark = "\"input_image\""u8.ToArray();
    private readonly byte[] _key = Encoding.UTF8.GetBytes(key);
    /// <summary>The pictures of the last message to the model from the user.</summary>
    private List<SessionPicture?> _sent = [];

    public IReadOnlyList<SessionPicture?>? Found { get; private set; }

    public static IEnumerable<JsonObject> In(JsonNode? content) => PictureLines.Blocks(content, LocalImage, PictureLines.Image);

    public void Read(ReadOnlySpan<byte> line)
    {
        var sent = line.IndexOf(SentMark) >= 0;
        if (Found is not null || (!sent && line.IndexOf(_key) < 0) || CompactJson.Parse(line)?[Payload] is not JsonObject payload)
        {
            return;
        }
        if (payload[Item] is JsonObject item && item[ItemId].AsText() == key)
        {
            Found = In(item[PictureLines.Content]).Select((b, i) => SessionPicture.OfUrl(b[ImageUrl].AsText()) ?? _sent.ElementAtOrDefault(i)).ToList();
        }
        else if (sent && payload["role"].AsText() == "user")
        {
            _sent = PictureLines.Blocks(payload[PictureLines.Content], InputImage).Select(b => SessionPicture.OfUrl(b[ImageUrl].AsText())).ToList();
        }
    }
}

/// <summary>Copilot writes each picture once, on a line of its own, and names it in the prompts it went with.</summary>
internal sealed class CopilotPictures(string key) : IPictureSearch
{
    private const string AssetId = "assetId";
    private const string MimeType = "mimeType";
    private const string Data = "data";
    private static readonly byte[] AssetMark = "\"type\":\"session.binary_asset\""u8.ToArray();
    private readonly byte[] _key = Encoding.UTF8.GetBytes(key);
    private readonly Dictionary<string, SessionPicture?> _assets = new(StringComparer.Ordinal);

    public IReadOnlyList<SessionPicture?>? Found { get; private set; }

    public static IEnumerable<JsonObject> In(JsonNode? attachments) =>
        (attachments as JsonArray)?.OfType<JsonObject>().Where(a => a[MimeType].AsText() is { } type && BackgroundPictures.Types.Values.Contains(type)) ?? [];

    public void Read(ReadOnlySpan<byte> line)
    {
        var asset = line.IndexOf(AssetMark) >= 0;
        if (Found is not null || (!asset && line.IndexOf(_key) < 0) || CompactJson.Parse(line)?[Data] is not JsonObject data)
        {
            return;
        }
        if (asset && data[AssetId].AsText() is { } id)
        {
            _assets[id] = SessionPicture.Of(data[MimeType].AsText(), data[Data].AsText());
        }
        else if (data["messageId"].AsText() == key)
        {
            Found = In(data["attachments"]).Select(a => a[AssetId].AsText() is { } sent ? _assets.GetValueOrDefault(sent) : null).ToList();
        }
    }
}
