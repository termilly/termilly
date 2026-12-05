using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using Microsoft.Win32;
using Termilly.Desktop.Services;

namespace Termilly.Desktop;

/// <summary>
/// Reads what this computer says about itself, each system its own way: Windows from the registry's BIOS key and its
/// power role, Linux from /sys (readable without root), macOS from sysctl and pmset. What can't be read stays null.
/// </summary>
internal sealed class SystemDeviceFacts(IProcessRunner processes) : IDeviceFacts
{
    private const string BiosKey = @"HARDWARE\DESCRIPTION\System\BIOS";
    private const string DmiFolder = "/sys/class/dmi/id";
    private const string PowerSupplies = "/sys/class/power_supply";
    /// <summary>
    /// A power supply's type file, and what a battery's says. Most are BAT0 or BAT1, some CMB0; a wireless mouse's or a
    /// UPS's battery says so too, but its scope says Device: it doesn't power this computer.
    /// </summary>
    private const string TypeFile = "type";
    private const string ScopeFile = "scope";
    private const string BatteryType = "Battery";
    private const string DeviceScope = "Device";
    /// <summary>What pmset -g batt says of a Mac's own battery.</summary>
    private const string MacBattery = "InternalBattery";
    /// <summary>A Mac's model (MacBookPro18,3; Apple silicon's newer ones only Mac14,2), and its power sources.</summary>
    private static readonly string[] AskModel = ["-n", "hw.model"];
    private static readonly string[] AskBattery = ["-g", "batt"];
    private const string WindowsOnly = "windows";
    /// <summary>POWER_PLATFORM_ROLE_V2: the version of the roles asked for, which knows slates.</summary>
    private const uint RoleVersion = 2;

    public DeviceFacts Read()
    {
        if (OperatingSystem.IsWindows())
        {
            return Windows();
        }
        return OperatingSystem.IsMacOS() ? Mac() : Linux();
    }

    [SupportedOSPlatform(WindowsOnly)]
    private static DeviceFacts Windows()
    {
        using var bios = Registry.LocalMachine.OpenSubKey(BiosKey);
        return new DeviceFacts(
            Maker: bios?.GetValue("SystemManufacturer") as string,
            Model: bios?.GetValue("SystemProductName") as string,
            PowerRole: PowerDeterminePlatformRoleEx(RoleVersion));
    }

    private static DeviceFacts Linux() => new(
        Chassis: int.TryParse(ReadLine(Path.Combine(DmiFolder, "chassis_type")), out var chassis) ? chassis : null,
        Maker: ReadLine(Path.Combine(DmiFolder, "sys_vendor")),
        Model: ReadLine(Path.Combine(DmiFolder, "product_name")),
        Battery: HasBattery());

    private DeviceFacts Mac() => new(
        Model: Ask("sysctl", AskModel)?.Trim(),
        Battery: Ask("pmset", AskBattery) is { } batt ? batt.Contains(MacBattery, StringComparison.Ordinal) : null);

    private static string? ReadLine(string path)
    {
        try
        {
            return File.ReadAllText(path).Trim();
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    private static bool? HasBattery()
    {
        try
        {
            return Directory.Exists(PowerSupplies)
                ? Directory.EnumerateDirectories(PowerSupplies).Any(d => ReadLine(Path.Combine(d, TypeFile)) == BatteryType && ReadLine(Path.Combine(d, ScopeFile)) != DeviceScope)
                : null;
        }
        catch (Exception e) when (Storage.IsFileError(e))
        {
            return null;
        }
    }

    /// <summary>A program's output, or null when it can't be run or fails.</summary>
    private string? Ask(string program, string[] arguments)
    {
        try
        {
            var result = processes.Run(new ProcessRequest(program, arguments));
            return result.Succeeded ? result.Text : null;
        }
        catch (Exception e) when (e is ProgramMissingException or ProcessTimeoutException)
        {
            return null;
        }
    }

    [DllImport("powrprof.dll")]
    [SupportedOSPlatform(WindowsOnly)]
    private static extern int PowerDeterminePlatformRoleEx(uint version);
}
