using System.Runtime.InteropServices;

namespace Termilly.Desktop;

/// <summary>
/// The cards Windows' screens hang off, read from Plug and Play: each screen's device sits under the card it's plugged
/// into, and that card's display interface opens it in the graphics kernel, which gives its LUID. Screens stay present
/// to Plug and Play while the session is shown through Remote Desktop, unlike the desktop's own outputs. Remote
/// Desktop's adapter and virtual screens' (indirect display) cards are left out, and so are cards that can't draw.
/// </summary>
internal sealed class WindowsGraphicsCards : IGraphicsCards
{
    /// <summary>GetSystemMetrics: the session is a Remote Desktop one.</summary>
    private const int RemoteSessionMetric = 0x1000;
    /// <summary>SetupDiGetClassDevs: only devices present now.</summary>
    private const uint PresentOnly = 0x2;
    /// <summary>CONFIGRET's success.</summary>
    private const uint ConfigOk = 0;
    /// <summary>Device ids and interface paths are far shorter than this.</summary>
    private const int DeviceIdLength = 512;
    /// <summary>D3DKMTQueryAdapterInfo: KMTQAITYPE_ADAPTERTYPE.</summary>
    private const int AdapterTypeQuery = 15;
    /// <summary>D3DKMT_ADAPTERTYPE's bits: it can draw; it's software (Remote Desktop's, WARP); it's an indirect display.</summary>
    private const uint RenderSupported = 1u << 0, SoftwareDevice = 1u << 2, IndirectDisplay = 1u << 6;

    private static readonly Guid MonitorClass = new("4d36e96e-e325-11ce-bfc1-08002be10318");
    private static readonly Guid DisplayAdapterInterface = new("1ca05180-a699-450a-9a0c-de4fbe3ddd89");

    public bool InRemoteSession => GetSystemMetrics(RemoteSessionMetric) != 0;

    public IReadOnlyList<ScreenCard> WithScreens() =>
        ScreenParents()
            .Select(CardOf)
            .OfType<GraphicsCardId>()
            .GroupBy(id => id)
            .Select(group => new ScreenCard(group.Key, group.Count()))
            .ToList();

    /// <summary>The device id of the card each present screen is plugged into, once per screen.</summary>
    private static List<string> ScreenParents()
    {
        var parents = new List<string>();
        var monitorClass = MonitorClass;
        var devices = SetupDiGetClassDevsW(ref monitorClass, IntPtr.Zero, IntPtr.Zero, PresentOnly);
        if (devices == new IntPtr(-1))
        {
            return parents;
        }
        try
        {
            var device = new DeviceInfo { Size = (uint)Marshal.SizeOf<DeviceInfo>() };
            for (uint i = 0; SetupDiEnumDeviceInfo(devices, i, ref device); i++)
            {
                var id = new char[DeviceIdLength];
                if (CM_Get_Parent(out var parent, device.DevInst, 0) == ConfigOk
                    && CM_Get_Device_IDW(parent, id, DeviceIdLength, 0) == ConfigOk)
                {
                    parents.Add(new string(id).TrimEnd('\0'));
                }
            }
        }
        finally
        {
            SetupDiDestroyDeviceInfoList(devices);
        }
        return parents;
    }

    /// <summary>The card's LUID, or null when it isn't a real card that draws (or Windows won't open it).</summary>
    private static GraphicsCardId? CardOf(string cardDeviceId)
    {
        var displayInterface = DisplayAdapterInterface;
        var path = new char[DeviceIdLength];
        if (CM_Get_Device_Interface_ListW(ref displayInterface, cardDeviceId, path, DeviceIdLength, 0) != ConfigOk)
        {
            return null;
        }
        var name = Marshal.StringToHGlobalUni(new string(path).Split('\0')[0]);
        try
        {
            var open = new OpenAdapter { DeviceName = name };
            if (D3DKMTOpenAdapterFromDeviceName(ref open) != 0)
            {
                return null;
            }
            var draws = Draws(open.Adapter);
            var close = new CloseAdapter { Adapter = open.Adapter };
            _ = D3DKMTCloseAdapter(ref close); // a handle that won't close goes with the process: nothing else to do
            return draws ? new GraphicsCardId(open.LuidLow, open.LuidHigh) : null;
        }
        finally
        {
            Marshal.FreeHGlobal(name);
        }
    }

    /// <summary>Whether the opened card draws itself: not software, not an indirect display.</summary>
    private static bool Draws(uint adapter)
    {
        var type = Marshal.AllocHGlobal(sizeof(uint));
        try
        {
            var query = new QueryAdapterInfo { Adapter = adapter, Type = AdapterTypeQuery, Data = type, DataSize = sizeof(uint) };
            if (D3DKMTQueryAdapterInfo(ref query) != 0)
            {
                return false;
            }
            var flags = (uint)Marshal.ReadInt32(type);
            return (flags & RenderSupported) != 0 && (flags & (SoftwareDevice | IndirectDisplay)) == 0;
        }
        finally
        {
            Marshal.FreeHGlobal(type);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct DeviceInfo
    {
        public uint Size;
        public Guid ClassGuid;
        public uint DevInst;
        public IntPtr Reserved;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct OpenAdapter
    {
        public IntPtr DeviceName;
        public uint Adapter;
        public uint LuidLow;
        public int LuidHigh;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CloseAdapter
    {
        public uint Adapter;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct QueryAdapterInfo
    {
        public uint Adapter;
        public int Type;
        public IntPtr Data;
        public uint DataSize;
    }

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int index);

    [DllImport("setupapi.dll", SetLastError = true)]
    private static extern IntPtr SetupDiGetClassDevsW(ref Guid classGuid, IntPtr enumerator, IntPtr parent, uint flags);

    [DllImport("setupapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetupDiEnumDeviceInfo(IntPtr devices, uint index, ref DeviceInfo device);

    [DllImport("setupapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetupDiDestroyDeviceInfoList(IntPtr devices);

    [DllImport("cfgmgr32.dll")]
    private static extern uint CM_Get_Parent(out uint parent, uint device, uint flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
    private static extern uint CM_Get_Device_IDW(uint device, [Out] char[] buffer, int length, uint flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
    private static extern uint CM_Get_Device_Interface_ListW(ref Guid interfaceClass, string deviceId, [Out] char[] buffer, int length, uint flags);

    [DllImport("gdi32.dll")]
    private static extern int D3DKMTOpenAdapterFromDeviceName(ref OpenAdapter open);

    [DllImport("gdi32.dll")]
    private static extern int D3DKMTCloseAdapter(ref CloseAdapter close);

    [DllImport("gdi32.dll")]
    private static extern int D3DKMTQueryAdapterInfo(ref QueryAdapterInfo query);
}
