param([string]$Original,[string]$Candidate,[string]$Tag='reuse-check',[ValidateSet('live','animation','both','stress')][string]$Mode='both',[int]$Pairs=3)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$node=(Resolve-Path 'node_modules/.bin/node.exe').Path
$env:ARGUS_TEST_DATA_ROOT=Join-Path $PWD 'target/test-profiles'
$env:ARGUS_LOCALE='zh-CN'
$env:ARGUS_GPUI_DIAGNOSTICS='1'
$basePath=(Resolve-Path -LiteralPath $Original).Path
$newPath=(Resolve-Path -LiteralPath $Candidate).Path
if((Get-FileHash $basePath).Hash -eq (Get-FileHash $newPath).Hash){throw 'identical builds'}
$flags=@('--pairs',"$Pairs",'--default-scheduling','--','--probe','target/debug/argus-window-probe.exe','--width','3120','--height','1984','--warmup','3')
$labels=@()
if ($Mode -in @('live','both')){
    & $node scripts/perf-ab.mjs "$Tag-live" $basePath $newPath @flags --seconds 1.2 --scenario "$PSScriptRoot/live.json" --history --no-capture *> "$PSScriptRoot/$Tag-live.log"
    $labels+="$Tag-live"
}
if ($Mode -in @('animation','both','stress')){
    $id=if($Mode -eq 'stress'){'stress'}else{'animation'}
    & $node scripts/perf-ab.mjs "$Tag-$id" $basePath $newPath @flags --seconds 6 --scenario "$PSScriptRoot/$id.json" --fixture tools/window-probe/fixtures/desktop.json --stream-fixture *> "$PSScriptRoot/$Tag-$id.log"
    $labels+="$Tag-$id"
}
& $node "$PSScriptRoot/read-memory.mjs" @labels |Set-Content "$PSScriptRoot/$Tag.csv" -Encoding utf8NoBOM
Write-Output "$Tag.csv"
