# Fetches KOSPI monthly close and KB Seoul apartment price index from Bank of Korea ECOS
# and writes data.js for index.html. API key is read from ecos_key.txt (same folder).
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$dir     = Split-Path -Parent $MyInvocation.MyCommand.Path
$keyFile = Join-Path $dir 'ecos_key.txt'
$outFile = Join-Path $dir 'data.js'
$logFile = Join-Path $dir 'update.log'
$inv     = [Globalization.CultureInfo]::InvariantCulture

function Write-Log($msg) {
    $line = '{0}  {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $msg
    Write-Host $line
    $old = @()
    if (Test-Path $logFile) { $old = @(Get-Content $logFile -Tail 199) }
    [IO.File]::WriteAllLines($logFile, [string[]]($old + $line))
}

function Get-Series($stat, $item, $start, $end, $key) {
    $url = "https://ecos.bok.or.kr/api/StatisticSearch/$key/json/kr/1/5000/$stat/M/$start/$end/$item"
    $res = $null
    for ($try = 1; $try -le 3; $try++) {
        try { $res = Invoke-RestMethod -Uri $url -TimeoutSec 60; break }
        catch { if ($try -eq 3) { throw "ECOS request failed ($stat/$item): $($_.Exception.Message)" }; Start-Sleep -Seconds 5 }
    }
    if (-not $res.StatisticSearch) {
        throw "ECOS returned no data ($stat/$item): $($res.RESULT.CODE) $($res.RESULT.MESSAGE)"
    }
    $parts = foreach ($r in $res.StatisticSearch.row) {
        $v = 0.0
        if ($r.TIME -match '^\d{6}$' -and [double]::TryParse([string]$r.DATA_VALUE, [Globalization.NumberStyles]::Float, $inv, [ref]$v)) {
            '["{0}",{1}]' -f $r.TIME, $v.ToString('R', $inv)
        }
    }
    if (@($parts).Count -lt 24) { throw "Too few rows for $stat/$item" }
    return ($parts -join ',')
}

try {
    # GitHub Actions passes the key via the ECOS_API_KEY secret; locally it comes from ecos_key.txt
    if ($env:ECOS_API_KEY) { $key = $env:ECOS_API_KEY; $src = 'ECOS_API_KEY' }
    elseif (Test-Path $keyFile) { $key = Get-Content $keyFile -Raw; $src = 'ecos_key.txt' }
    else { throw "No API key: set ECOS_API_KEY or create ecos_key.txt" }
    $key = $key -replace '[^A-Za-z0-9]', ''   # drop BOM, quotes, newlines
    if ($key -notmatch '^[A-Za-z0-9]{10,64}$') { throw "$src has an invalid key format (length $($key.Length))" }

    $end   = (Get-Date).ToString('yyyyMM')
    $kospi = Get-Series '901Y014' '1070000' '200001' $end $key   # KOSPI close (monthly)
    $apt   = Get-Series '901Y062' 'P63ACA'  '200001' $end $key   # KB apartment sale price index, Seoul

    $stamp = (Get-Date).ToString('yyyy-MM-ddTHH:mm:sszzz')
    $js = "window.DASH_DATA = {`"updatedAt`":`"$stamp`",`"kospi`":[$kospi],`"apt`":[$apt]};`n"

    $tmp = "$outFile.tmp"
    [IO.File]::WriteAllText($tmp, $js, (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $tmp -Destination $outFile -Force
    Write-Log "OK  data.js updated"
    exit 0
}
catch {
    Write-Log "ERR $($_.Exception.Message)"
    exit 1
}
