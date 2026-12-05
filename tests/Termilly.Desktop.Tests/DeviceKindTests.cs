namespace Termilly.Desktop.Tests;

/// <summary>What kind of computer each one's facts make it (DeviceKinds.cs), for its icon in the sidebar.</summary>
public sealed class DeviceKindTests
{
    [Theory]
    [InlineData(10, DeviceKinds.Laptop)] // notebook
    [InlineData(9, DeviceKinds.Laptop)] // laptop
    [InlineData(31, DeviceKinds.Laptop)] // convertible
    [InlineData(3, DeviceKinds.Desktop)]
    [InlineData(35, DeviceKinds.Desktop)] // mini PC
    [InlineData(23, DeviceKinds.Server)] // rack mount
    [InlineData(1, DeviceKinds.Unknown)] // "other"
    public void TheCaseSaysWhichOnLinux(int chassis, string kind) => Assert.Equal(kind, DeviceKind.Of(new DeviceFacts(Chassis: chassis)));

    [Theory]
    [InlineData(2, DeviceKinds.Laptop)] // mobile
    [InlineData(8, DeviceKinds.Laptop)] // slate
    [InlineData(1, DeviceKinds.Desktop)]
    [InlineData(3, DeviceKinds.Desktop)] // workstation
    [InlineData(4, DeviceKinds.Server)] // enterprise server
    [InlineData(0, DeviceKinds.Unknown)] // unspecified
    public void ThePowerRoleSaysWhichOnWindows(int role, string kind) => Assert.Equal(kind, DeviceKind.Of(new DeviceFacts(PowerRole: role)));

    [Theory]
    [InlineData("MacBookPro18,3", null, DeviceKinds.Laptop)]
    [InlineData("Macmini9,1", null, DeviceKinds.Desktop)]
    [InlineData("iMac21,1", null, DeviceKinds.Desktop)]
    [InlineData("Mac14,2", true, DeviceKinds.Laptop)] // Apple silicon models no longer say which: the battery does
    [InlineData("Mac14,3", false, DeviceKinds.Desktop)] // a Mac mini
    [InlineData("Mac14,3", null, DeviceKinds.Unknown)] // its battery unknown
    [InlineData("VirtualMac2,1", null, DeviceKinds.Server)]
    public void AMacSaysWhichByItsModelOrBattery(string model, bool? battery, string kind) =>
        Assert.Equal(kind, DeviceKind.Of(new DeviceFacts(Model: model, Battery: battery)));

    [Theory]
    [InlineData("QEMU", "Standard PC (Q35 + ICH9, 2009)", DeviceKinds.Server)]
    [InlineData("Microsoft Corporation", "Virtual Machine", DeviceKinds.Server)]
    [InlineData("innotek GmbH", "VirtualBox", DeviceKinds.Server)]
    [InlineData("Hetzner", "vServer", DeviceKinds.Cloud)]
    [InlineData("Amazon EC2", "m5.large", DeviceKinds.Cloud)]
    public void VirtualAndCloudMachinesAreKnownByTheirMaker(string maker, string model, string kind) =>
        Assert.Equal(kind, DeviceKind.Of(new DeviceFacts(Chassis: 1, Maker: maker, Model: model)));

    [Fact]
    public void AVirtualMachineIsntTakenForADesktopByItsCase() =>
        Assert.Equal(DeviceKinds.Server, DeviceKind.Of(new DeviceFacts(Chassis: 3, Maker: "VMware, Inc.", Model: "VMware7,1")));

    [Fact]
    public void ABatteryAloneMakesALaptop() => Assert.Equal(DeviceKinds.Laptop, DeviceKind.Of(new DeviceFacts(Battery: true)));

    [Fact]
    public void NothingKnownIsUnknown() => Assert.Equal(DeviceKinds.Unknown, DeviceKind.Of(new DeviceFacts()));

    [Fact]
    public void ThisComputersFactsCanBeRead()
    {
        var kind = DeviceKind.Of(new SystemDeviceFacts(new Services.ProcessRunner()).Read());
        Assert.Contains(kind, DeviceKinds.All);
    }
}
