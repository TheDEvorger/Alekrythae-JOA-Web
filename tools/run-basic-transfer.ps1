param()
$ErrorActionPreference='Stop'
$taskRoot=Split-Path $PSScriptRoot -Parent
$coreBin=Join-Path $taskRoot '../Alekrythae-Core/tests/Core.DesktopTests/bin/Debug/net10.0-windows10.0.19041.0/win-x64'
$fixture=Join-Path $taskRoot ('test-output/transfer-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
$build=Join-Path $fixture 'build'
New-Item -ItemType Directory -Path (Join-Path $build 'deps') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'native-transfer/TransferCheck.csproj') -Destination $build
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'native-transfer/Program.cs') -Destination $build
foreach($name in @('Alekrythae Core.dll','Microsoft.Data.Sqlite.dll','SQLitePCLRaw.core.dll',
 'SQLitePCLRaw.batteries_v2.dll','SQLitePCLRaw.provider.e_sqlite3.dll','e_sqlite3.dll')){
 Copy-Item -LiteralPath (Join-Path $coreBin $name) -Destination (Join-Path $build 'deps')
}
dotnet build (Join-Path $build 'TransferCheck.csproj') --nologo --ignore-failed-sources -p:NuGetAudit=false -v:q
if($LASTEXITCODE -ne 0){throw 'Transfer acceptance build failed.'}
dotnet (Join-Path $build 'bin/Debug/net10.0-windows10.0.19041.0/Core.Compatibility.dll') $fixture
if($LASTEXITCODE -ne 0){throw 'Transfer acceptance failed.'}
Write-Output $fixture
