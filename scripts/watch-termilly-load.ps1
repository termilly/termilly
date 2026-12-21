# Logs every running Termilly's load, every few seconds: what its page and GPU process use, and (for one started
# with TERMILLY_DEVTOOLS_PORT) what the page itself is doing. Ctrl+C stops it. Reads only; changes nothing.
#   pwsh scripts/watch-termilly-load.ps1 [-IntervalSeconds 5] [-DevToolsPorts 9333,9334] [-Path load.csv]
param(
    [ValidateRange(1, 3600)][int]$IntervalSeconds = 5,
    [int[]]$DevToolsPorts = @(9333, 9334),
    [string]$Path = "termilly-load-$(Get-Date -Format yyyyMMdd-HHmmss).csv"
)
$ErrorActionPreference = 'Stop'
$MB = 1MB
$RealData = Join-Path $env:LOCALAPPDATA 'Termilly'
$DevToolsTimeoutMs = 3000

# Which Termilly a WebView2 process belongs to: its data folder, named by the folder ("main" for the real one).
function Get-InstanceName([string]$commandLine) {
    if ($commandLine -notmatch '--user-data-dir="?([^"]+?)"?(\s--|$)') { return $null }
    $data = Split-Path (Split-Path $Matches[1])
    if ($data -eq $RealData) { return 'main' }
    $leaf = Split-Path $data -Leaf
    if ($leaf -eq 'data') { return Split-Path (Split-Path $data) -Leaf }
    return $leaf
}

function Get-GpuMemory {
    $byPid = @{}
    try {
        foreach ($c in Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory) {
            if ($c.Name -match '^pid_(\d+)_') { $byPid[[int]$Matches[1]] += [long]$c.DedicatedUsage + [long]$c.SharedUsage }
        }
    } catch [Microsoft.Management.Infrastructure.CimException] { }
    return $byPid
}

# The page's own counters over the DevTools protocol: cumulative, so the caller takes differences.
function Get-PageMetrics([int]$port) {
    try {
        $page = Invoke-RestMethod "http://127.0.0.1:$port/json/list" -TimeoutSec 2 | Where-Object type -EQ 'page' | Select-Object -First 1
    } catch [System.Net.Http.HttpRequestException], [System.OperationCanceledException] { return $null }
    if (-not $page) { return $null }
    $ws = [System.Net.WebSockets.ClientWebSocket]::new()
    $cancel = [System.Threading.CancellationTokenSource]::new($DevToolsTimeoutMs)
    try {
        $ws.ConnectAsync([uri]$page.webSocketDebuggerUrl, $cancel.Token).Wait()
        foreach ($msg in '{"id":1,"method":"Performance.enable"}', '{"id":2,"method":"Performance.getMetrics"}') {
            $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
            $ws.SendAsync([ArraySegment[byte]]::new($bytes), 'Text', $true, $cancel.Token).Wait()
        }
        $buffer = [byte[]]::new(1MB)
        while ($true) {
            $text = ''
            do {
                $r = $ws.ReceiveAsync([ArraySegment[byte]]::new($buffer), $cancel.Token).GetAwaiter().GetResult()
                $text += [Text.Encoding]::UTF8.GetString($buffer, 0, $r.Count)
            } until ($r.EndOfMessage)
            $reply = $text | ConvertFrom-Json
            if ($reply.id -eq 2) {
                $m = @{}; foreach ($x in $reply.result.metrics) { $m[$x.name] = $x.value }
                return $m
            }
        }
    } catch [System.AggregateException], [System.OperationCanceledException], [System.Net.WebSockets.WebSocketException] {
        return $null
    } finally { $ws.Dispose(); $cancel.Dispose() }
}

# DevTools port -> instance, through the browser process listening on it.
function Get-PortInstances($procs) {
    $map = @{}
    foreach ($port in $DevToolsPorts) {
        $listen = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $listen) { continue }
        $owner = $procs | Where-Object ProcessId -EQ $listen.OwningProcess
        if ($owner) { $map[(Get-InstanceName $owner.CommandLine)] = $port }
    }
    return $map
}

$lastCpu = @{}; $lastThread = @{}; $lastMetrics = @{}; $lastTime = $null
"{0,-8} {1,-10} {2,6} {3,6} {4,8} {5,6} {6,8} {7,8} {8,7} {9,7} {10,7}" -f 'time', 'instance', 'page', 'main%', 'pageMB', 'gpu', 'gpuMemMB', 'jsMB', 'nodes', 'lay/s', 'js%'
while ($true) {
    $now = Get-Date
    $span = if ($lastTime) { ($now - $lastTime).TotalSeconds } else { 0 }
    $procs = @(Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'" | Where-Object CommandLine -Match 'webview-exe-name=Termilly\.exe')
    $gpuMem = Get-GpuMemory
    $ports = Get-PortInstances $procs
    foreach ($group in $procs | Group-Object { Get-InstanceName $_.CommandLine }) {
        $row = [ordered]@{ Time = $now.ToString('HH:mm:ss'); Instance = $group.Name; PageCores = 0.0; MainThreadPct = 0.0; PageMB = 0
            GpuCores = 0.0; GpuMemMB = 0; JsHeapMB = $null; Nodes = $null; LayoutsPerSec = $null; ScriptPct = $null }
        foreach ($p in $group.Group) {
            $type = if ($p.CommandLine -match '--type=(\S+)') { $Matches[1] } else { 'browser' }
            $proc = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
            if (-not $proc) { continue }
            $cpu = $proc.TotalProcessorTime.TotalSeconds
            $cores = if ($span -and $lastCpu.ContainsKey($p.ProcessId)) { ($cpu - $lastCpu[$p.ProcessId]) / $span } else { 0 }
            $lastCpu[$p.ProcessId] = $cpu
            if ($type -eq 'renderer') {
                $row.PageCores += $cores; $row.PageMB += [int]($proc.PrivateMemorySize64 / $MB)
                foreach ($t in $proc.Threads) {
                    $key = "$($p.ProcessId)/$($t.Id)"; $ms = $t.TotalProcessorTime.TotalMilliseconds
                    if ($span -and $lastThread.ContainsKey($key)) { $row.MainThreadPct = [Math]::Max($row.MainThreadPct, ($ms - $lastThread[$key]) / ($span * 10)) }
                    $lastThread[$key] = $ms
                }
            } elseif ($type -eq 'gpu-process') {
                $row.GpuCores += $cores; $row.GpuMemMB += [int]($gpuMem[[int]$p.ProcessId] / $MB)
            }
        }
        if ($ports.ContainsKey($group.Name) -and ($m = Get-PageMetrics $ports[$group.Name])) {
            $row.JsHeapMB = [int]($m.JSHeapUsedSize / $MB); $row.Nodes = [int]$m.Nodes
            $prev = $lastMetrics[$group.Name]
            if ($prev -and $span) {
                $row.LayoutsPerSec = [Math]::Round(($m.LayoutCount - $prev.LayoutCount) / $span, 1)
                $row.ScriptPct = [int](100 * ($m.ScriptDuration - $prev.ScriptDuration) / $span)
            }
            $lastMetrics[$group.Name] = $m
        }
        $row.PageCores = [Math]::Round($row.PageCores, 2); $row.GpuCores = [Math]::Round($row.GpuCores, 2); $row.MainThreadPct = [int]$row.MainThreadPct
        "{0,-8} {1,-10} {2,6} {3,6} {4,8} {5,6} {6,8} {7,8} {8,7} {9,7} {10,7}" -f @($row.Values)
        [pscustomobject]$row | Export-Csv -LiteralPath $Path -Append
    }
    $lastTime = $now
    Start-Sleep -Seconds $IntervalSeconds
}
