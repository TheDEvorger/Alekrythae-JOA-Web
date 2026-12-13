param([switch]$Resume)
$ErrorActionPreference = 'Stop'
$taskWorkspace = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent)).TrimEnd('\')
$taskPrefix = $taskWorkspace + '\'
function Resolve-TaskPath([string]$relative) {
    $absolute = [IO.Path]::GetFullPath((Join-Path $taskWorkspace $relative))
    if (-not $absolute.StartsWith($taskPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Target escaped workspace.' }
    return $absolute
}
function Remove-VerifiedTree([string]$absolute) {
    $extended = '\\?\' + $absolute
    $item = Get-Item -Force -LiteralPath $extended -ErrorAction SilentlyContinue
    if (-not $item) { return }
    if (-not $item.PSIsContainer) { [IO.File]::Delete($extended); return }
    $children = @(Get-ChildItem -Force -Recurse -LiteralPath $extended)
    foreach ($child in $children) {
        if (-not $child.FullName.StartsWith($extended+'\', [StringComparison]::OrdinalIgnoreCase) -or
            ($child.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unsafe child refused.' }
    }
    foreach ($file in @($children | Where-Object { -not $_.PSIsContainer })) { [IO.File]::Delete($file.FullName) }
    foreach ($directory in @($children | Where-Object { $_.PSIsContainer } | Sort-Object { $_.FullName.Length } -Descending)) {
        [IO.Directory]::Delete($directory.FullName)
    }
    [IO.Directory]::Delete($extended)
    if (Get-Item -Force -LiteralPath $extended -ErrorAction SilentlyContinue) { throw 'Cleanup target remains.' }
}
function Assert-Package([string]$folder) {
    $manifest = Get-Content -Encoding UTF8 -Raw -LiteralPath (Join-Path $folder 'package-files.json') | ConvertFrom-Json
    foreach ($entry in $manifest.files) {
        $file = [IO.Path]::GetFullPath((Join-Path $folder $entry.path))
        if (-not $file.StartsWith($folder + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Package path escaped.' }
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $entry.sha256) { throw ('Package changed: ' + $entry.path) }
    }
    return $manifest
}
$evidence = Resolve-TaskPath 'artifacts/basic-polish-acceptance'
$audit = Get-Content -Encoding UTF8 -Raw -LiteralPath (Join-Path $evidence 'audit.json') | ConvertFrom-Json
if ($audit.revision -ne 222 -or $audit.jsTests -ne 186) { throw 'R222 acceptance evidence required.' }
$latest = Get-Content -Encoding UTF8 -Raw -LiteralPath (Resolve-TaskPath '.quality/latest-js-package.json') | ConvertFrom-Json
$current = [IO.Path]::GetFullPath($latest.folder)
if (-not $current.StartsWith((Resolve-TaskPath 'release') + '\JOA-BASIC-R222-', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Current R222 package required.'
}
$currentManifest = Assert-Package $current
if ($currentManifest.architectureRevision -ne 222) { throw 'Wrong package revision.' }
Copy-Item -LiteralPath (Resolve-TaskPath 'test-results-current.txt') -Destination (Join-Path $evidence 'js-tests.txt') -Force
Copy-Item -LiteralPath (Join-Path $current 'package-files.json') -Destination (Join-Path $evidence 'package.json') -Force
$relativeTargets = @('test-output', 'tools/native-transfer/bin', 'tools/native-transfer/obj', 'test-results-current.txt',
    'release/JOA-BASIC-R221-20261116T175841-34a1')
$recordPath = Resolve-TaskPath '.quality/r222-cleanup.json'
$prior = if ($Resume) { Get-Content -Encoding UTF8 -Raw -LiteralPath $recordPath | ConvertFrom-Json } else { $null }
if ($Resume -and ($prior.status -ne 'verified' -or $prior.currentPackage -ne $current)) { throw 'Verified interrupted cleanup required.' }
$targets = @()
foreach ($relative in $relativeTargets) {
    $absolute = Resolve-TaskPath $relative
    if (-not (Test-Path -LiteralPath $absolute)) { continue }
    $item = Get-Item -Force -LiteralPath $absolute
    $descendants = @($item)
    if ($item.PSIsContainer) { $descendants += @(Get-ChildItem -Force -Recurse -LiteralPath $absolute) }
    if (@($descendants | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }).Count) { throw 'Reparse target refused.' }
    if ($relative -like 'release/*') {
        $oldManifest = Assert-Package $absolute
        if ($oldManifest.architectureRevision -ne 221) { throw 'Only obsolete R221 may be removed.' }
    }
    if ($relative -eq 'test-output' -and -not $Resume) {
        foreach ($fixture in Get-ChildItem -Force -LiteralPath $absolute) {
            if (-not $fixture.PSIsContainer -or $fixture.Name -notmatch '^(native|transfer)-[a-f0-9]{8}$') { throw 'Unknown test output refused.' }
            $marker = if ($fixture.Name.StartsWith('native-')) { 'source-provenance.json' } else { 'result.json' }
            if (-not (Test-Path -LiteralPath (Join-Path $fixture.FullName $marker))) { throw 'Synthetic fixture provenance missing.' }
        }
    }
    $files = @($descendants | Where-Object { -not $_.PSIsContainer })
    $targets += [pscustomobject]@{ relative=$relative; path=$absolute; files=$files.Count; bytes=($files | Measure-Object Length -Sum).Sum }
}
if ($Resume) {
    $targets = @($prior.targets)
    foreach ($target in $targets) {
        if ($relativeTargets -notcontains $target.relative -or (Resolve-TaskPath $target.relative) -ne $target.path) { throw 'Prior target identity mismatch.' }
    }
}
function Assert-Protected {
    foreach ($entry in $audit.protectedFiles.PSObject.Properties) {
        $file = Resolve-TaskPath $entry.Name
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $entry.Value) { throw ('Protected file changed: ' + $entry.Name) }
    }
}
Assert-Protected
$record = [ordered]@{ status='verified'; authorization='17 November user request to clean obsolete files';
    scope='synthetic test copies, generated transfer build caches, scratch test log, verified obsolete R221 package';
    currentPackage=$current; evidence='artifacts/basic-polish-acceptance'; targets=$targets;
    files=($targets | Measure-Object files -Sum).Sum; bytes=($targets | Measure-Object bytes -Sum).Sum;
    protectedFiles=@($audit.protectedFiles.PSObject.Properties).Count; createdUtc=[DateTime]::UtcNow.ToString('o') }
$encoding = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText($recordPath, ($record | ConvertTo-Json -Depth 10), $encoding)
foreach ($target in $targets) {
    $verified = Resolve-TaskPath $target.relative
    if ($verified -ne $target.path) { throw 'Target identity changed.' }
    Remove-VerifiedTree $verified
}
Assert-Protected
$null = Assert-Package $current
$record.status = 'complete'
$record.completedUtc = [DateTime]::UtcNow.ToString('o')
[IO.File]::WriteAllText($recordPath, ($record | ConvertTo-Json -Depth 10), $encoding)
[pscustomobject]@{ status=$record.status; files=$record.files; bytes=$record.bytes; currentPackage=$current } | ConvertTo-Json -Compress
