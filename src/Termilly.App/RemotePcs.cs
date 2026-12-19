using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Security;
using System.Net.WebSockets;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Termilly.Desktop.Security;

namespace Termilly.Desktop;

/// <summary>
/// Another Termilly computer this one is paired with: its name, its address (host:port of its phone server), the token
/// its pairing gave, and its certificate authority (DER, base64), the only one trusted for it.
/// </summary>
internal sealed record RemotePc(string Id, string Name, string Address, string Token, string Authority);

/// <summary>The paired computers, kept in the vault (their tokens let anyone holding them type there).</summary>
internal sealed class RemotePcStore(Vault vault)
{
    private const string FileName = "computers.tmw";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly Lock _lock = new();

    private string FilePath => vault.PathOf(FileName);

    public IReadOnlyList<RemotePc> List()
    {
        lock (_lock)
        {
            using var doc = vault.ReadJson(FilePath);
            return doc?.RootElement.Deserialize<List<RemotePc>>(Json) ?? [];
        }
    }

    /// <summary>Keeps a computer; one at the same address replaces the old pairing.</summary>
    public void Add(RemotePc pc)
    {
        lock (_lock)
        {
            var list = List().Where(p => !string.Equals(p.Address, pc.Address, StringComparison.OrdinalIgnoreCase)).Append(pc).ToList();
            vault.WriteSealed(FilePath, JsonSerializer.Serialize(list, Json));
        }
    }

    public void Remove(string id)
    {
        lock (_lock)
        {
            vault.WriteSealed(FilePath, JsonSerializer.Serialize(List().Where(p => p.Id != id).ToList(), Json));
        }
    }
}

/// <summary>Opens a live connection to a paired computer: the network, behind an interface so tests stand in for it.</summary>
internal interface IPcConnector
{
    Task<WebSocket> ConnectAsync(RemotePc pc, CancellationToken cancel);
}

/// <summary>The real connection, over the computer's phone server (<see cref="PcConnection.ConnectAsync"/>).</summary>
internal sealed class PcConnector : IPcConnector
{
    public async Task<WebSocket> ConnectAsync(RemotePc pc, CancellationToken cancel) =>
        await PcConnection.ConnectAsync(pc, cancel).ConfigureAwait(false);
}

/// <summary>
/// Reaching another Termilly over its phone server (Phone/PhoneServer.cs): pairing with the code its Settings › Remote
/// shows, and its live connection. Its certificate is checked against its own authority only, fetched at pairing (the
/// code the user types proves this computer to it; the authority is kept from then on).
/// </summary>
internal static class PcConnection
{
    public const int DefaultPort = SettingValues.PhonePort.Default;
    /// <summary>What an address is read with: a scheme without a port of its own, so a typed 443 is kept.</summary>
    private const string AddressScheme = "termilly://";
    private const string SchemeEnd = "://";
    /// <summary>What a computer's paired name ends with on the other side ("LAPTOP (Termilly)"): it isn't a phone.</summary>
    public const string ComputerMark = " (Termilly)";
    private const string AuthorityPath = "/termilly.cer";
    private const string PairPath = "/api/pair";
    private const string LivePath = "/api/live";
    private const string TokenCookie = "termilly";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);
    private const int ReceiveBuffer = 16 * 1024;
    /// <summary>How often a quiet live connection is pinged, so a dropped one is noticed.</summary>
    private const int KeepAliveSeconds = 20;
    private static readonly TimeSpan KeepAlive = TimeSpan.FromSeconds(KeepAliveSeconds);

    /// <summary>"192.168.0.108", "https://desktop.local:8765/" or "desktop:9000" as host:port; null when it isn't one.</summary>
    public static string? AddressOf(string text)
    {
        var trimmed = text.Trim();
        if (trimmed.Length == 0)
        {
            return null;
        }
        var scheme = trimmed.IndexOf(SchemeEnd, StringComparison.Ordinal);
        var rest = scheme < 0 ? trimmed : trimmed[(scheme + SchemeEnd.Length)..];
        if (!Uri.TryCreate(AddressScheme + rest, UriKind.Absolute, out var uri) || string.IsNullOrEmpty(uri.Host))
        {
            return null;
        }
        return $"{uri.Host}:{(uri.Port < 0 ? DefaultPort : uri.Port)}";
    }

    /// <summary>
    /// Whether a server certificate comes from this computer's authority. Whatever name or address reached it will do (its
    /// plain name, a VPN's, a tunnel's): the authority is that computer's own and signs for nothing else, so it says more
    /// than the name does.
    /// </summary>
    public static bool Trusted(X509Certificate? certificate, X509Certificate2 authority, SslPolicyErrors errors)
    {
        if (certificate is null || errors.HasFlag(SslPolicyErrors.RemoteCertificateNotAvailable))
        {
            return false;
        }
        using var chain = new X509Chain();
        chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
        chain.ChainPolicy.CustomTrustStore.Add(authority);
        chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
        using var server = new X509Certificate2(certificate);
        return chain.Build(server);
    }

    /// <summary>The fields of a pairing's request and answer (Phone/PhoneAppApi.cs).</summary>
    private static class PairFields
    {
        public const string Code = "code";
        public const string Name = "name";
        public const string Computer = "computer";
        public const string Error = "error";
    }

    /// <summary>A certificate's fingerprint (SHA-256, hex): how computers know each other's authority.</summary>
    public static string FingerprintOf(byte[] der) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(der));

    /// <summary>
    /// Pairs with the Termilly at <paramref name="address"/>: fetches its authority, then hands it the code over HTTPS
    /// checked against that authority. Throws <see cref="InvalidOperationException"/> with what went wrong, for the user.
    /// </summary>
    /// <param name="myAuthority">This computer's authority's fingerprint: the other refuses one it shows itself.</param>
    public static async Task<RemotePc> PairAsync(string address, string code, string myName, string? myAuthority, CancellationToken cancel)
    {
        try
        {
            return await PairWithAsync(address, code, myName, myAuthority, cancel).ConfigureAwait(false);
        }
        // Its answer isn't a certificate, or is that it has none.
        catch (Exception e) when (e is System.Security.Cryptography.CryptographicException or HttpRequestException { StatusCode: not null })
        {
            throw new InvalidOperationException($"There’s no Termilly at {address}: another program answers there. Check the port in Settings › Remote on that computer.", e);
        }
        catch (Exception e) when (e is HttpRequestException or IOException or TaskCanceledException)
        {
            throw new InvalidOperationException($"Couldn’t reach Termilly at {address}. Is Remote access on there (Settings › Remote)?", e);
        }
    }

    private static async Task<RemotePc> PairWithAsync(string address, string code, string myName, string? myAuthority, CancellationToken cancel)
    {
        using var plain = new HttpClient { Timeout = Timeout };
        var der = await plain.GetByteArrayAsync(new Uri($"http://{address}{AuthorityPath}"), cancel).ConfigureAwait(false);
        using var authority = X509CertificateLoader.LoadCertificate(der);
        using var handler = new HttpClientHandler { ServerCertificateCustomValidationCallback = (_, cert, _, errors) => Trusted(cert, authority, errors), UseCookies = false };
        using var secure = new HttpClient(handler) { Timeout = Timeout };
        var body = new JsonObject { [PairFields.Code] = code, [PairFields.Name] = myName, [PairFields.Computer] = myAuthority }.ToJsonString();
        using var response = await secure.PostAsync(new Uri($"https://{address}{PairPath}"), new StringContent(body, Encoding.UTF8, "application/json"), cancel).ConfigureAwait(false);
        var answer = await AnswerOf(response, cancel).ConfigureAwait(false);
        if (response.StatusCode == HttpStatusCode.Conflict && answer?[PairFields.Error].AsText() is { } refused)
        {
            throw new InvalidOperationException(refused);
        }
        var token = response.Headers.TryGetValues("Set-Cookie", out var cookies) ? cookies.Select(TokenFrom).FirstOrDefault(t => t is not null) : null;
        if (response.StatusCode == HttpStatusCode.Forbidden || token is null)
        {
            throw new InvalidOperationException("That code didn’t work: it’s wrong or old. Show a new one there, in Settings › Remote › Pair a computer.");
        }
        var name = answer?[PairFields.Name].AsText() is { Length: > 0 } own ? own : await NameOf(address).ConfigureAwait(false);
        return new RemotePc(Guid.NewGuid().ToString("N"), name, address, token, Convert.ToBase64String(der));
    }

    /// <summary>An answer's JSON; null when it has none.</summary>
    private static async Task<JsonObject?> AnswerOf(HttpResponseMessage response, CancellationToken cancel)
    {
        try
        {
            return JsonNode.Parse(await response.Content.ReadAsStringAsync(cancel).ConfigureAwait(false)) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string? TokenFrom(string cookie)
    {
        var first = cookie.Split(';')[0].Trim();
        return first.StartsWith(TokenCookie + "=", StringComparison.Ordinal) && first.Length > TokenCookie.Length + 1 ? first[(TokenCookie.Length + 1)..] : null;
    }

    /// <summary>The computer's own name where the network says it (its first label), else its address.</summary>
    private static async Task<string> NameOf(string address)
    {
        var host = address[..address.LastIndexOf(':')];
        try
        {
            var entry = IPAddress.TryParse(host, out _) ? await Dns.GetHostEntryAsync(host).ConfigureAwait(false) : null;
            var name = entry?.HostName.Split('.')[0];
            return string.IsNullOrEmpty(name) || name == host ? host : name;
        }
        catch (System.Net.Sockets.SocketException)
        {
            return host;
        }
    }

    /// <summary>
    /// An HTTPS client for the computer's API, trusting only its own authority and sending this computer's token (its
    /// files, for Copy to: Features/RemotePcFiles.cs).
    /// </summary>
    public static HttpClient ClientFor(RemotePc pc, TimeSpan timeout)
    {
        var authority = X509CertificateLoader.LoadCertificate(Convert.FromBase64String(pc.Authority));
        var handler = new HttpClientHandler { ServerCertificateCustomValidationCallback = (_, cert, _, errors) => Trusted(cert, authority, errors), UseCookies = false };
        var client = new HttpClient(handler, disposeHandler: true) { Timeout = timeout, BaseAddress = new Uri($"https://{pc.Address}") };
        client.DefaultRequestHeaders.Add(Phone.PhoneAppApi.CookieHeader, $"{TokenCookie}={pc.Token}");
        return client;
    }

    /// <summary>Opens the computer's live connection (what its phone app gets), with this computer's token.</summary>
    public static async Task<ClientWebSocket> ConnectAsync(RemotePc pc, CancellationToken cancel)
    {
        var authority = X509CertificateLoader.LoadCertificate(Convert.FromBase64String(pc.Authority));
        var socket = new ClientWebSocket();
        socket.Options.SetRequestHeader(Phone.PhoneAppApi.CookieHeader, $"{TokenCookie}={pc.Token}");
        socket.Options.RemoteCertificateValidationCallback = (_, cert, _, errors) => Trusted(cert, authority, errors);
        socket.Options.KeepAliveInterval = KeepAlive;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        timeout.CancelAfter(Timeout);
        try
        {
            await socket.ConnectAsync(new Uri($"wss://{pc.Address}{LivePath}"), timeout.Token).ConfigureAwait(false);
            return socket;
        }
        catch
        {
            socket.Dispose();
            throw;
        }
        finally
        {
            authority.Dispose();
        }
    }

    /// <summary>The next message on a live connection, or null once it's closed.</summary>
    public static async Task<JsonObject?> ReceiveAsync(WebSocket socket, CancellationToken cancel)
    {
        var buffer = new byte[ReceiveBuffer];
        using var message = new MemoryStream();
        while (true)
        {
            var got = await socket.ReceiveAsync(buffer, cancel).ConfigureAwait(false);
            if (got.MessageType == WebSocketMessageType.Close)
            {
                return null;
            }
            message.Write(buffer, 0, got.Count);
            if (got.EndOfMessage)
            {
                try
                {
                    return JsonNode.Parse(message.ToArray()) as JsonObject ?? [];
                }
                catch (JsonException)
                {
                    return [];
                }
            }
        }
    }

    /// <summary>Sends a message; <paramref name="gate"/> keeps sends one at a time, as a WebSocket needs.</summary>
    public static async Task SendAsync(WebSocket socket, SemaphoreSlim gate, JsonObject message, CancellationToken cancel)
    {
        var bytes = Encoding.UTF8.GetBytes(message.ToJsonString());
        await gate.WaitAsync(cancel).ConfigureAwait(false);
        try
        {
            await socket.SendAsync(bytes, WebSocketMessageType.Text, true, cancel).ConfigureAwait(false);
        }
        finally
        {
            gate.Release();
        }
    }
}
