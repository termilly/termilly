namespace Termilly.Desktop;

/// <summary>
/// What kind of computer one is, for its icon in the sidebar (js/machines.js): found by each computer itself
/// (<see cref="DeviceKind.Of"/>) and sent to the computers paired with it. One that found none can be picked by hand.
/// </summary>
internal static class DeviceKinds
{
    public const string Desktop = "desktop";
    public const string Laptop = "laptop";
    /// <summary>A server, or a virtual machine on one.</summary>
    public const string Server = "server";
    /// <summary>A machine rented from a cloud (its maker says so: Amazon EC2, Hetzner, Google…).</summary>
    public const string Cloud = "cloud";
    /// <summary>Nothing said which: shown as a desktop, and the only kind the user can pick another for.</summary>
    public const string Unknown = "unknown";

    public static readonly IReadOnlyList<string> All = [Desktop, Laptop, Server, Cloud, Unknown];
}

/// <summary>
/// What a computer says about itself: its case (SMBIOS chassis type), its maker and model, whether it has a battery of
/// its own, and on Windows its power role (PowerDeterminePlatformRoleEx). Any of them may be missing.
/// </summary>
internal sealed record DeviceFacts(int? Chassis = null, string? Maker = null, string? Model = null, bool? Battery = null, int? PowerRole = null);

/// <summary>Reads <see cref="DeviceFacts"/> from the system: behind an interface, as it touches the machine.</summary>
internal interface IDeviceFacts
{
    DeviceFacts Read();
}

/// <summary>Which of <see cref="DeviceKinds"/> a computer is, from its facts.</summary>
internal static class DeviceKind
{
    /// <summary>SMBIOS chassis types (DMTF DSP0134, 7.4.1) of portable machines: portable, laptop, notebook, hand held, sub notebook, tablet, convertible, detachable.</summary>
    private static readonly HashSet<int> PortableCases = [8, 9, 10, 11, 14, 30, 31, 32];
    /// <summary>Desktop, low profile, pizza box, mini tower, tower, all in one, space-saving, lunch box, sealed-case, mini PC, stick PC.</summary>
    private static readonly HashSet<int> DesktopCases = [3, 4, 5, 6, 7, 13, 15, 16, 24, 35, 36];
    /// <summary>Main server chassis, rack mount, multi-system, blade, blade enclosure.</summary>
    private static readonly HashSet<int> ServerCases = [17, 23, 25, 28, 29];

    /// <summary>Power roles (POWER_PLATFORM_ROLE): desktop, mobile, workstation, enterprise server, SOHO server, appliance PC, performance server, slate.</summary>
    private static class Roles
    {
        public const int Desktop = 1;
        public const int Mobile = 2;
        public const int Workstation = 3;
        public const int EnterpriseServer = 4;
        public const int SohoServer = 5;
        public const int AppliancePc = 6;
        public const int PerformanceServer = 7;
        public const int Slate = 8;
    }

    /// <summary>Makers and models that only a cloud's machines carry.</summary>
    private static readonly string[] CloudMakers = ["Amazon EC2", "Google", "Hetzner", "DigitalOcean", "OpenStack", "Alibaba Cloud", "Linode", "Akamai", "Vultr", "Scaleway", "OVH", "Oracle Cloud"];
    /// <summary>What virtual machines report as their maker or model (Hyper-V says "Virtual Machine" by Microsoft).</summary>
    private static readonly string[] VirtualMarks = ["QEMU", "KVM", "VMware", "VirtualBox", "innotek", "Virtual Machine", "Parallels", "Xen", "Bochs", "VirtualMac", "Apple Virtual"];
    /// <summary>Apple's model names: a MacBook is a laptop; these are desktops.</summary>
    private const string MacLaptop = "MacBook";
    private static readonly string[] MacDesktops = ["Macmini", "iMac", "MacPro", "MacStudio", "Mac mini", "Mac Pro", "Mac Studio"];
    /** Apple silicon's newer models all say "Mac" and a number (Mac14,3 is a Mac mini, Mac14,2 a MacBook Air). */
    private const string AppleModel = "Mac";

    public static string Of(DeviceFacts facts)
    {
        var said = $"{facts.Maker} {facts.Model}";
        if (Says(said, CloudMakers))
        {
            return DeviceKinds.Cloud;
        }
        if (Says(said, VirtualMarks))
        {
            return DeviceKinds.Server;
        }
        if (facts.Model?.StartsWith(MacLaptop, StringComparison.OrdinalIgnoreCase) == true)
        {
            return DeviceKinds.Laptop;
        }
        if (Says(facts.Model ?? "", MacDesktops))
        {
            return DeviceKinds.Desktop;
        }
        // A Mac of those says nothing more: with a battery of its own it's a MacBook, without one a mini, Studio, iMac or Pro.
        if (facts.Model?.StartsWith(AppleModel, StringComparison.Ordinal) == true && facts.Battery is { } battery)
        {
            return battery ? DeviceKinds.Laptop : DeviceKinds.Desktop;
        }
        return OfCase(facts.Chassis) ?? OfRole(facts.PowerRole) ?? (facts.Battery == true ? DeviceKinds.Laptop : DeviceKinds.Unknown);
    }

    private static bool Says(string text, string[] marks) => marks.Any(m => text.Contains(m, StringComparison.OrdinalIgnoreCase));

    private static string? OfCase(int? chassis) => chassis switch
    {
        { } c when PortableCases.Contains(c) => DeviceKinds.Laptop,
        { } c when DesktopCases.Contains(c) => DeviceKinds.Desktop,
        { } c when ServerCases.Contains(c) => DeviceKinds.Server,
        _ => null,
    };

    private static string? OfRole(int? role) => role switch
    {
        Roles.Mobile or Roles.Slate => DeviceKinds.Laptop,
        Roles.Desktop or Roles.Workstation or Roles.AppliancePc => DeviceKinds.Desktop,
        Roles.EnterpriseServer or Roles.SohoServer or Roles.PerformanceServer => DeviceKinds.Server,
        _ => null,
    };
}
