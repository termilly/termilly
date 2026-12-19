# Run before leaving Termilly overnight. Ctrl+C stops sampling.
param(
    [ValidateRange(1,86400)][int]$IntervalSeconds = 60,
    [ValidateRange(1,100000)][int]$Samples = 720,
    [string]$Path = "termilly-memory-$(Get-Date -Format yyyyMMdd-HHmmss).csv"
)
$ErrorActionPreference = 'Stop'
for ($i = 0; $i -lt $Samples; $i++) {
    if ($i) { Start-Sleep -Seconds $IntervalSeconds }
    $stamp = (Get-Date).ToString('o')
    $all = Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe' OR name='Termilly.exe'"
    $hosts = @($all | Where-Object Name -EQ 'Termilly.exe')
    if (!$hosts) { break }
    $browsers = @($all | Where-Object { $_.ParentProcessId -in $hosts.ProcessId -and $_.Name -eq 'msedgewebview2.exe' })
    $children = @($all | Where-Object { $_.ParentProcessId -in $browsers.ProcessId })
    # Windows reports one instance per process and adapter. Missing counters
    # (older drivers) leave the GPU columns empty, distinct from zero usage.
    $graphics = @{}
    try {
        $counters = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory
        foreach ($counter in $counters) {
            if ($counter.Name -match '^pid_(\d+)_') {
                $key = $Matches[1]
                if (!$graphics[$key]) { $graphics[$key] = @{ Committed = 0L; Dedicated = 0L; Shared = 0L } }
                $graphics[$key].Committed += $counter.TotalCommitted
                $graphics[$key].Dedicated += $counter.DedicatedUsage
                $graphics[$key].Shared += $counter.SharedUsage
            }
        }
    } catch {
        if (!$i) { Write-Warning 'GPU memory counters unavailable. Recording process memory only.' }
    }
    ($hosts + $browsers + $children) | ForEach-Object {
        $gpu = $graphics[[string]$_.ProcessId]
        $role = if ($_.Name -eq 'Termilly.exe') { 'host' }
                elseif ($_.CommandLine -match '--type=(\S+)') { $Matches[1] }
                elseif ($_.ProcessId -in $browsers.ProcessId) { 'browser' }
                else { 'unknown' }
        [pscustomobject]@{
            Time = $stamp
            Role = $role
            PID = $_.ProcessId
            Parent = $_.ParentProcessId
            PrivateBytes = $_.PrivatePageCount
            WorkingSetBytes = $_.WorkingSetSize
            Handles = $_.HandleCount
            CpuSeconds = ($_.UserModeTime + $_.KernelModeTime) / 1e7
            Started = $_.CreationDate.ToString('o')
            GpuCommittedBytes = $gpu.Committed
            GpuDedicatedBytes = $gpu.Dedicated
            GpuSharedBytes = $gpu.Shared
        }
    } | Export-Csv -LiteralPath $Path -NoTypeInformation -Append
}
