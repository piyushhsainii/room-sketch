param([Parameter(Mandatory)][int]$GpuProcessId)
$ErrorActionPreference = 'Stop'
# Windows GPU process counters include the browser compositor and driver resources.
while (Get-Process -Id $GpuProcessId -ErrorAction SilentlyContinue) {
    $timestamp = [DateTime]::UtcNow.ToString('o')
    Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Filter "Name LIKE 'pid_$($GpuProcessId)_%'" |
        Where-Object { $_.Name.StartsWith("pid_${GpuProcessId}_") } |
        ForEach-Object { "$timestamp $($_.Name) $($_.DedicatedUsage) $($_.SharedUsage)" }
    Start-Sleep -Milliseconds 500
}
