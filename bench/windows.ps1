param([string]$Program,[string]$Tag,[string]$Older,[string[]]$Cases=@('normal','opaque','warp','rapid','snapshots','interactions','retained','opaque-charts','scroll-copy'))
$ErrorActionPreference='Stop'
$env:ARGUS_TEST_DATA_ROOT=(Join-Path $PWD 'target/test-profiles')
$env:ARGUS_LOCALE='zh-CN'
$node=(Resolve-Path 'node_modules/.bin/node.exe').Path
$probe='target/debug/argus-window-probe.exe'
$exe=(Resolve-Path -LiteralPath $Program).Path
$log=Join-Path $PSScriptRoot "$Tag.log"
foreach($kind in $Cases){
    $label="$Tag-$kind"
    $old="$Older-$kind"
    $opt=@('--probe',$probe,'--executable',$exe)
    $cap=($kind -in @('normal','opaque','warp','rapid','transition'))
    if($cap){
        $opt=@("$PSScriptRoot/$kind.json")+ $opt + @('--fixture','tools/window-probe/fixtures/desktop.json','--theme',$(if($kind -eq 'opaque'){'light'}else{'dark'}))
        $script='scripts/ui-shots.mjs'
    }else{
        $script='scripts/ui-smoke.mjs'
        if($kind -in @('retained','opaque-charts')){
            $opt+=@('--retained','--require-chart-layers')
            if($kind -eq 'opaque-charts'){$opt+='--opaque-window'}
        }else{
            $opt+="--$kind"
        }
    }
    Add-Content $log "$label start $(Get-Date -Format HH:mm:ss)"
    & $node $script $label @opt *> "$PSScriptRoot/$label.log"
    $rc=$LASTEXITCODE
    Add-Content $log "$label $rc $(Get-Date -Format HH:mm:ss)"
    if($cap -and $Older -and (Test-Path "target/native-validation/$label/results.json")){
        & $node scripts/compare-shots.mjs $label $old *> "$PSScriptRoot/diff-$label.log"
        Add-Content $log "diff-$label $LASTEXITCODE"
    }
}
Get-Content $log
