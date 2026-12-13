"use strict";
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const execute = promisify(execFile);
module.exports = async function privateGpuSample(hostPid, { samples = 1 } = {}) {
    if (!Number.isSafeInteger(hostPid) || hostPid <= 0) throw Error("Private host PID required");
    if (!Number.isSafeInteger(samples) || samples < 1 || samples > 5) throw Error("1–5 bounded GPU samples required");
    const script = `$ErrorActionPreference='Stop';try{
        $processes=Get-CimInstance Win32_Process;
        $scopedIds=@(${hostPid});for($i=0;$i -lt 8;$i++){
            $children=@($processes|Where-Object{$scopedIds -contains $_.ParentProcessId}|Select-Object -ExpandProperty ProcessId);
            $scopedIds=@($scopedIds+$children|Select-Object -Unique);
        }
        $pattern='^pid_('+($scopedIds -join '|')+')_';
        $readings=@();for($sample=0;$sample -lt ${samples};$sample++){
            if($sample -gt 0){Start-Sleep -Milliseconds 1000}
            $engines=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine|Where-Object{$_.Name -match $pattern});
            $values=@($engines|ForEach-Object{[double]$_.UtilizationPercentage});
            $readings+=@{maxEnginePercent=($values|Measure-Object -Maximum).Maximum;enginePercentSum=($values|Measure-Object -Sum).Sum};
        }
        @{available=($engines.Count -gt 0);engineCount=$engines.Count;samples=$readings;
          maxEnginePercent=($readings.maxEnginePercent|Measure-Object -Maximum).Maximum;
          meanEnginePercent=($readings.maxEnginePercent|Measure-Object -Average).Average;
          enginePercentSum=($readings.enginePercentSum|Measure-Object -Maximum).Maximum}|ConvertTo-Json -Depth 4 -Compress;
    }catch{@{available=$false;error=$_.Exception.Message}|ConvertTo-Json -Compress}`;
    try {
        const result = await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script],
            { windowsHide: true, timeout: 15000, encoding: "utf8" });
        return JSON.parse(result.stdout);
    } catch (error) { return { available: false, error: error.message }; }
};
