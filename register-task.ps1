# Registers a daily Windows scheduled task (current user, no admin) that runs update.ps1.
# Remove later with:  Unregister-ScheduledTask -TaskName 'KOSPI-Dashboard-Update' -Confirm:$false
$dir    = Split-Path -Parent $MyInvocation.MyCommand.Path
$script = Join-Path $dir 'update.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`"" -WorkingDirectory $dir
$trigger  = New-ScheduledTaskTrigger -Daily -At 9:00am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName 'KOSPI-Dashboard-Update' -Action $action -Trigger $trigger -Settings $settings `
    -Description 'Daily ECOS data refresh for kospi-dashboard' -Force | Out-Null
Write-Host 'Registered: KOSPI-Dashboard-Update (daily 09:00, runs later if PC was off)'
