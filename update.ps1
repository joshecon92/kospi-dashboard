# Refreshes dashboard data files.
#   data.js        : Bank of Korea ECOS  (KOSPI monthly close, KB Seoul apartment index)
#   data-nasdaq.js : FRED (NASDAQCOM, DGS10, DFEDTARU, DCOILWTICO) for 2018 and 2026
# Keys come from env vars (GitHub Actions secrets) or local files ecos_key.txt / fred_key.txt.
# Each source is independent: if one fails the other is still written, and the exit code is 1.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$dir     = Split-Path -Parent $MyInvocation.MyCommand.Path
$logFile = Join-Path $dir 'update.log'
$inv     = [Globalization.CultureInfo]::InvariantCulture
$stamp   = (Get-Date).ToString('yyyy-MM-ddTHH:mm:sszzz')
$failed  = 0

function Write-Log($msg) {
    $line = '{0}  {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $msg
    Write-Host $line
    $old = @()
    if (Test-Path $logFile) { $old = @(Get-Content $logFile -Tail 199) }
    [IO.File]::WriteAllLines($logFile, [string[]]($old + $line))
}

function Get-Key($envName, $fileName) {
    $k = [Environment]::GetEnvironmentVariable($envName); $src = $envName
    if (-not $k) {
        $p = Join-Path $dir $fileName
        if (-not (Test-Path $p)) { throw "No API key: set $envName or create $fileName" }
        $k = Get-Content $p -Raw; $src = $fileName
    }
    $k = $k -replace '[^A-Za-z0-9]', ''   # drop BOM, quotes, newlines
    if ($k -notmatch '^[A-Za-z0-9]{10,64}$') { throw "$src has an invalid key format (length $($k.Length))" }
    return $k
}

function Invoke-Json($url, $label) {
    for ($try = 1; $try -le 3; $try++) {
        try { return Invoke-RestMethod -Uri $url -TimeoutSec 60 }
        catch {
            if ($try -eq 3) { throw "request failed ($label): $($_.Exception.Message)" }
            Start-Sleep -Seconds 5
        }
    }
}

function Format-Num([double]$v) { $v.ToString('R', $inv) }

function Save-Js($name, $js) {
    $out = Join-Path $dir $name
    $tmp = "$out.tmp"
    [IO.File]::WriteAllText($tmp, $js, (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $tmp -Destination $out -Force
}

# ---------------- ECOS ----------------
function Get-EcosSeries($stat, $item, $start, $end, $key) {
    $res = Invoke-Json "https://ecos.bok.or.kr/api/StatisticSearch/$key/json/kr/1/5000/$stat/M/$start/$end/$item" "ECOS $stat/$item"
    if (-not $res.StatisticSearch) { throw "ECOS returned no data ($stat/$item): $($res.RESULT.CODE) $($res.RESULT.MESSAGE)" }
    $parts = foreach ($r in $res.StatisticSearch.row) {
        $v = 0.0
        if ($r.TIME -match '^\d{6}$' -and [double]::TryParse([string]$r.DATA_VALUE, [Globalization.NumberStyles]::Float, $inv, [ref]$v)) {
            '["{0}",{1}]' -f $r.TIME, (Format-Num $v)
        }
    }
    if (@($parts).Count -lt 24) { throw "Too few rows for $stat/$item" }
    return ($parts -join ',')
}

try {
    $key   = Get-Key 'ECOS_API_KEY' 'ecos_key.txt'
    $end   = (Get-Date).ToString('yyyyMM')
    $kospi = Get-EcosSeries '901Y014' '1070000' '200001' $end $key   # KOSPI close (monthly)
    $apt   = Get-EcosSeries '901Y062' 'P63ACA'  '200001' $end $key   # KB apartment sale price index, Seoul
    Save-Js 'data.js' "window.DASH_DATA = {`"updatedAt`":`"$stamp`",`"kospi`":[$kospi],`"apt`":[$apt]};`n"
    Write-Log 'OK  data.js (ECOS)'
}
catch { Write-Log "ERR ECOS: $($_.Exception.Message)"; $failed++ }

# Yahoo Finance daily closes for ^IXIC after $afterDate (unofficial endpoint; used only to
# fill the 1-2 most recent sessions FRED has not published yet). Skips a session still open.
function Get-YahooTail($afterDate) {
    $res = Invoke-RestMethod -Uri 'https://query1.finance.yahoo.com/v8/finance/chart/%5EIXIC?range=1mo&interval=1d' `
        -UserAgent 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' -TimeoutSec 30
    $r = $res.chart.result[0]
    if (-not $r) { throw 'empty Yahoo response' }
    $off   = [long]$r.meta.gmtoffset
    $start = [long]$r.meta.currentTradingPeriod.regular.start
    $end   = [long]$r.meta.currentTradingPeriod.regular.end
    $now   = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $openDay = [DateTimeOffset]::FromUnixTimeSeconds($start + $off).ToString('yyyy-MM-dd')
    $ts = @($r.timestamp); $cl = @($r.indicators.quote[0].close)
    $out = @()
    for ($i = 0; $i -lt $ts.Count; $i++) {
        if ($null -eq $cl[$i]) { continue }
        $d = [DateTimeOffset]::FromUnixTimeSeconds([long]$ts[$i] + $off).ToString('yyyy-MM-dd')
        if ($d -le $afterDate) { continue }
        if ($d -eq $openDay -and $now -lt $end) { continue }   # today's session not closed yet
        $out += , @($d, [double]$cl[$i])
    }
    return , $out
}

# ---------------- FRED ----------------
try {
    $key = Get-Key 'FRED_API_KEY' 'fred_key.txt'
    $windows = @(
        @('2017-12-01', '2018-12-31'),
        @('2025-12-01', (Get-Date).ToString('yyyy-MM-dd'))
    )
    $yahooDates = @()
    $parts = foreach ($s in 'NASDAQCOM', 'DGS10', 'DFEDTARU', 'DCOILWTICO') {
        $lastDate = ''
        $rows = foreach ($w in $windows) {
            $url = "https://api.stlouisfed.org/fred/series/observations?series_id=$s&api_key=$key&file_type=json&observation_start=$($w[0])&observation_end=$($w[1])"
            $res = Invoke-Json $url "FRED $s"
            foreach ($o in $res.observations) {
                $v = 0.0
                if ($o.date -match '^\d{4}-\d{2}-\d{2}$' -and [double]::TryParse([string]$o.value, [Globalization.NumberStyles]::Float, $inv, [ref]$v)) {
                    $lastDate = $o.date
                    '["{0}",{1}]' -f $o.date, (Format-Num $v)
                }
            }
        }
        if (@($rows).Count -lt 50) { throw "Too few rows for $s" }
        if ($s -eq 'NASDAQCOM') {
            try {
                foreach ($y in (Get-YahooTail $lastDate)) {
                    $rows = @($rows) + ('["{0}",{1}]' -f $y[0], (Format-Num $y[1]))
                    $yahooDates += $y[0]
                }
            }
            catch { Write-Log "WARN Yahoo tail skipped: $($_.Exception.Message)" }
        }
        '"{0}":[{1}]' -f $s, ($rows -join ',')
    }
    $yd = ($yahooDates | ForEach-Object { '"' + $_ + '"' }) -join ','
    Save-Js 'data-nasdaq.js' "window.NASDAQ_DATA = {`"updatedAt`":`"$stamp`",`"yahooDates`":[$yd],`"series`":{$($parts -join ',')}};`n"
    Write-Log "OK  data-nasdaq.js (FRED$(if ($yahooDates.Count) { ' + Yahoo ' + ($yahooDates -join ',') }))"
}
catch { Write-Log "ERR FRED: $($_.Exception.Message)"; $failed++ }

if ($failed -gt 0) { exit 1 } else { exit 0 }
