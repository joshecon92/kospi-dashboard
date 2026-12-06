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
    $kospi = Get-EcosSeries '901Y014' '1080000' '200001' $end $key   # KOSPI monthly average
    $apt   = Get-EcosSeries '901Y062' 'P63ACA'  '200001' $end $key   # KB apartment sale price index, Seoul

    # The monthly KOSPI table is published weeks after month end. Fill finished months it
    # does not have yet with the average of that month's daily closes (802Y001/0001000 =
    # KOSPI index, daily) - the same definition ECOS uses for 1080000 (KOSPI monthly average).
    # A month counts as finished only when daily data from a later month already exists,
    # so a month whose last sessions ECOS has not posted yet is never averaged short.
    $filled = @()
    try {
        $lastM = [regex]::Match($kospi, '"(\d{6})",[^\]]*\]$').Groups[1].Value
        $from  = [DateTime]::ParseExact($lastM + '01', 'yyyyMMdd', $inv).AddMonths(1)
        $today = [DateTime]::UtcNow.AddHours(9)
        if ($from -lt $today) {
            $res = Invoke-Json "https://ecos.bok.or.kr/api/StatisticSearch/$key/json/kr/1/1000/802Y001/D/$($from.ToString('yyyyMMdd'))/$($today.ToString('yyyyMMdd'))/0001000" 'ECOS 802Y001 daily'
            $rows = @($res.StatisticSearch.row | Where-Object { $_.TIME -match '^\d{8}$' } | Sort-Object TIME)
            $months = @($rows | ForEach-Object { $_.TIME.Substring(0, 6) } | Select-Object -Unique)
            foreach ($m in $months) {
                if (-not ($months | Where-Object { $_ -gt $m })) { continue }   # month not proven finished
                $vals = @($rows | Where-Object { $_.TIME.StartsWith($m) } | ForEach-Object {
                    $x = 0.0
                    if ([double]::TryParse([string]$_.DATA_VALUE, [Globalization.NumberStyles]::Float, $inv, [ref]$x) -and $x -gt 0) { $x }
                })
                if ($vals.Count -ge 10) {   # a full trading month has ~20 sessions
                    $v = [Math]::Round((($vals | Measure-Object -Average).Average), 2)
                    $kospi += ',["{0}",{1}]' -f $m, (Format-Num $v)
                    $filled += $m
                }
            }
        }
    }
    catch { Write-Log "WARN KOSPI daily fill skipped: $($_.Exception.Message)" }
    $fj = ($filled | ForEach-Object { '"' + $_ + '"' }) -join ','

    Save-Js 'data.js' "window.DASH_DATA = {`"updatedAt`":`"$stamp`",`"kospiFromDaily`":[$fj],`"kospi`":[$kospi],`"apt`":[$apt]};`n"
    Write-Log "OK  data.js (ECOS$(if ($filled.Count) { ', KOSPI ' + ($filled -join ',') + ' from daily average' }))"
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

# ---------------- KB (monthly apartment sale price index) ----------------
# KB Land data hub endpoint (no key). Korean query/JSON names are kept percent-encoded so
# this file stays ASCII (Windows PowerShell 5.1 misreads non-ASCII in BOM-less scripts).
function U($s) { [uri]::UnescapeDataString($s) }
$KB_Q   = '%EC%9B%94%EA%B0%84%EC%A3%BC%EA%B0%84%EA%B5%AC%EB%B6%84%EC%BD%94%EB%93%9C=01&%EB%A7%A4%EB%AC%BC%EC%A2%85%EB%B3%84%EA%B5%AC%EB%B6%84=01&%EB%A7%A4%EB%A7%A4%EC%A0%84%EC%84%B8%EC%BD%94%EB%93%9C=01'
$KB_PER = '%EA%B8%B0%EA%B0%84'                                       # period (years)
$KB_REG = '%EC%A7%80%EC%97%AD%EC%BD%94%EB%93%9C'                     # region code
$K_LIST = U '%EB%8D%B0%EC%9D%B4%ED%84%B0%EB%A6%AC%EC%8A%A4%ED%8A%B8'   # data list
$K_DATE = U '%EB%82%A0%EC%A7%9C%EB%A6%AC%EC%8A%A4%ED%8A%B8'           # date list
$K_UPD  = U '%EC%97%85%EB%8D%B0%EC%9D%B4%ED%8A%B8%EC%9D%BC%EC%9E%90'   # update date
$K_CODE = U '%EC%A7%80%EC%97%AD%EC%BD%94%EB%93%9C'                   # region code
$K_NAME = U '%EC%A7%80%EC%97%AD%EB%AA%85'                            # region name

function Get-KB($region, $mode = '01', $years = 27) {
    # mode 01 = monthly, 02 = weekly
    $q = $KB_Q -replace '^([^=]+)=01', ('$1=' + $mode)
    $url = "https://data-api.kbland.kr/bfmstat/weekMnthlyHuseTrnd/priceIndex?$q&$KB_PER=$years"
    if ($region) { $url += "&$KB_REG=$region" }
    for ($try = 1; $try -le 3; $try++) {
        try {
            $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 90 -UserAgent 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
            $text = [Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray())
            $j = $text | ConvertFrom-Json
            if (-not $j.dataBody.data) { throw 'empty KB response' }
            return $j.dataBody.data
        }
        catch {
            if ($try -eq 3) { throw "KB request failed ($region): $($_.Exception.Message)" }
            Start-Sleep -Seconds 5
        }
    }
}

try {
    $want = @('0000000000', '1100000000', '1T0000', '2B0000', '4A0000', '4100000000', '2800000000', '4129000000')
    $dates = $null; $kbUpd = ''; $series = [ordered]@{}; $names = [ordered]@{}
    # top level + every child of Seoul (gu), Gyeonggi (si/gu) and Incheon (gu/gun)
    foreach ($reg in @($null, '1A0000', '1B0000', '4100000000', '2800000000')) {
        $d = Get-KB $reg
        $dl = @($d.$K_DATE | ForEach-Object { [string]$_ })
        # KB is an unofficial endpoint and these strings end up inside a deployed .js file:
        # accept only plain yyyyMM / yyyyMMdd values, never raw text.
        if ($dl.Count -lt 24 -or @($dl | Where-Object { $_ -notmatch '^\d{6}$' }).Count) { throw "KB monthly dates in unexpected format ($reg)" }
        if (-not $dates) { $dates = $dl; $kbUpd = [string]$d.$K_UPD; if ($kbUpd -notmatch '^\d{8}$') { $kbUpd = '' } }
        elseif ($dl[-1] -ne $dates[-1] -or $dl.Count -ne $dates.Count) { throw "KB date lists differ ($reg)" }
        foreach ($row in $d.$K_LIST) {
            $code = [string]$row.$K_CODE
            if ($code -notmatch '^[0-9A-Z]{4,10}$') { continue }
            if (-not ($reg -or $want -contains $code)) { continue }
            if ($series.Contains($code)) { continue }
            $nm = ([string]$row.$K_NAME) -replace '[\x00-\x1F  "\\<>]', ''
            $names[$code] = $nm
            $vals = @($row.dataList)[0..($dates.Count - 1)] | ForEach-Object {
                $v = 0.0
                if ($null -ne $_ -and [double]::TryParse([string]$_, [Globalization.NumberStyles]::Float, $inv, [ref]$v) -and $v -gt 0) { [Math]::Round($v, 4).ToString('R', $inv) } else { 'null' }
            }
            $series[$code] = '[' + ($vals -join ',') + ']'
        }
    }
    if ($series.Count -lt 90) { throw "KB returned only $($series.Count) series" }

    # weekly index (last 2 years) for the same regions
    $wDates = $null; $wUpd = ''; $wSeries = [ordered]@{}
    foreach ($reg in @($null, '1A0000', '1B0000', '4100000000', '2800000000')) {
        $d = Get-KB $reg '02' 2
        $dl = @($d.$K_DATE | ForEach-Object { [string]$_ })
        if ($dl.Count -lt 30 -or @($dl | Where-Object { $_ -notmatch '^\d{8}$' }).Count) { throw "KB weekly dates in unexpected format ($reg)" }
        if (-not $wDates) { $wDates = $dl; $wUpd = [string]$d.$K_UPD; if ($wUpd -notmatch '^\d{8}$') { $wUpd = '' } }
        elseif ($dl[-1] -ne $wDates[-1] -or $dl.Count -ne $wDates.Count) { throw "KB weekly date lists differ ($reg)" }
        foreach ($row in $d.$K_LIST) {
            $code = [string]$row.$K_CODE
            if (-not $series.Contains($code) -or $wSeries.Contains($code)) { continue }
            $vals = @($row.dataList)[0..($wDates.Count - 1)] | ForEach-Object {
                $v = 0.0
                if ($null -ne $_ -and [double]::TryParse([string]$_, [Globalization.NumberStyles]::Float, $inv, [ref]$v) -and $v -gt 0) { [Math]::Round($v, 4).ToString('R', $inv) } else { 'null' }
            }
            $wSeries[$code] = '[' + ($vals -join ',') + ']'
        }
    }
    if ($wSeries.Count -lt 90 -or $wDates.Count -lt 30) { throw "KB weekly returned only $($wSeries.Count) series / $($wDates.Count) weeks" }

    $dj  = ($dates | ForEach-Object { '"' + $_ + '"' }) -join ','
    $sj  = ($series.Keys | ForEach-Object { '"' + $_ + '":' + $series[$_] }) -join ','
    $nj  = ($names.Keys | ForEach-Object { '"' + $_ + '":"' + $names[$_] + '"' }) -join ','
    $wdj = ($wDates | ForEach-Object { '"' + $_ + '"' }) -join ','
    $wsj = ($wSeries.Keys | ForEach-Object { '"' + $_ + '":' + $wSeries[$_] }) -join ','
    Save-Js 'data-housing.js' ("window.HOUSING_DATA = {`"updatedAt`":`"$stamp`",`"kbUpdated`":`"$kbUpd`",`"dates`":[$dj],`"names`":{$nj},`"series`":{$sj}," +
        "`"weekly`":{`"kbUpdated`":`"$wUpd`",`"dates`":[$wdj],`"series`":{$wsj}}};`n")
    Write-Log "OK  data-housing.js (KB monthly $($series.Count) series to $($dates[-1]); weekly $($wSeries.Count) series to $($wDates[-1]))"
}
catch { Write-Log "ERR KB: $($_.Exception.Message)"; $failed++ }

if ($failed -gt 0) { exit 1 } else { exit 0 }
